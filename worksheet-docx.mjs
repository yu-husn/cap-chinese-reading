import {
  AlignmentType, Document, HeadingLevel, ImageRun, LineRuleType, Packer, Paragraph,
  Table, TableCell, TableLayoutType, TableRow, TextRun, UnderlineType, WidthType
} from './vendor/docx.mjs';

const page = {width: 11906, height: 16838};
const margin = {top: 1008, right: 1008, bottom: 1008, left: 1008};
const pageContentWidth = Math.floor((page.width - margin.left - margin.right) / 15);
const font = {ascii: 'DFKai-SB', hAnsi: 'DFKai-SB', eastAsia: 'DFKai-SB', cs: 'DFKai-SB'};
const fontSize = 26;
const singleLine = {line: 240, lineRule: LineRuleType.AUTO};
const blockSelector = 'article, aside, blockquote, dd, details, div, dl, dt, figure, figcaption, h1, h2, h3, h4, h5, h6, img, ol, p, section, table, ul';
const skipped = '.pdf-page, .source-note, summary, script, style, template, button, form';

function isElement(node) {
  return node.nodeType === 1;
}

function isIgnored(node, mode) {
  if (!isElement(node)) return false;
  return node.matches(skipped) ||
    (mode === 'question' && node.matches('.exam-answers, .exam-answer, .exam-tip')) ||
    (node.matches('a') && node.closest('.exam-explanation-source'));
}

function textRuns(text, options) {
  const runs = [];
  const cleaned = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/\r\n?/g, '\n');
  const lines = options.preserveLines ? cleaned.split('\n') : [cleaned.replace(/[ \t\n]+/g, ' ')];
  for (const [index, line] of lines.entries()) {
    if (index) runs.push(new TextRun({break: 1}));
    if (line) {
      runs.push(new TextRun({
        text: line, font, bold: options.bold, italics: options.italics,
        underline: options.underline ? {type: UnderlineType.SINGLE} : undefined,
      }));
    }
  }
  return runs;
}

function decodeImage(file) {
  return new Promise((resolve, reject) => {
    const localUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(localUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(localUrl);
      reject(new Error('無法解讀圖片。'));
    };
    image.src = localUrl;
  });
}

async function readImage(url) {
  const response = await fetch(url, {mode: 'same-origin'});
  if (!response.ok) throw new Error('找不到圖片。');
  const file = await response.blob();
  const bitmap = await decodeImage(file);
  const width = bitmap.naturalWidth;
  const height = bitmap.naturalHeight;
  if (!width || !height) throw new Error('圖片沒有有效的尺寸。');

  if (file.type === 'image/png' || file.type === 'image/jpeg') {
    return {type: file.type === 'image/png' ? 'png' : 'jpg', data: new Uint8Array(await file.arrayBuffer()), width, height};
  }

  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1800 / width, 2200 / height);
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('無法轉換圖片格式。');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!png) throw new Error('無法轉換圖片格式。');
  return {type: 'png', data: new Uint8Array(await png.arrayBuffer()), width, height};
}

async function imageRun(node, context) {
  const alternative = node.getAttribute('alt')?.trim();
  try {
    const path = node.getAttribute('src');
    const url = path ? new URL(path, document.baseURI) : null;
    if (!url || url.origin !== location.origin) throw new Error('圖片來源無效。');
    if (!context.images.has(url.href)) context.images.set(url.href, readImage(url));
    const {type, data, width, height} = await context.images.get(url.href);
    const displayWidth = Number.parseFloat(node.style.getPropertyValue('--art-width')) || width;
    const scale = Math.min(1, displayWidth / width, context.width / width, 810 / height);
    return new ImageRun({
      type, data,
      transformation: {width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale))},
      altText: {name: '原題圖片', title: '原題圖片', description: alternative || '原題圖片'},
    });
  } catch (error) {
    const imageLabel = alternative ? `「${alternative.slice(0, 50)}」` : '';
    throw new Error(`無法嵌入試題圖片${imageLabel}，請重新下載 Word 檔。`, {cause: error});
  }
}

async function inlineRuns(nodes, context) {
  const runs = [];
  for (const node of nodes) {
    if (isIgnored(node, context.mode)) continue;
    if (node.nodeType === 3) {
      runs.push(...textRuns(node.data, context));
      continue;
    }
    if (!isElement(node)) continue;
    if (node.matches('br')) runs.push(new TextRun({break: 1}));
    else if (node.matches('img')) runs.push(await imageRun(node, context));
    else {
      runs.push(...await inlineRuns(node.childNodes, {
        ...context,
        bold: context.bold || node.matches('strong, b'),
        italics: context.italics || node.matches('em, i'),
        underline: context.underline || node.matches('u'),
      }));
    }
  }
  return runs;
}

async function convertList(node, context) {
  const paragraphs = [];
  for (const [index, item] of [...node.children].entries()) {
    if (!item.matches('li')) continue;
    const optionLabel = item.querySelector(':scope > .option-label');
    const label = optionLabel?.textContent.trim() || (node.matches('ol') ? `${index + 1}.` : '•');
    const content = [...item.childNodes].filter(child => child !== optionLabel);
    const runs = await inlineRuns(content, {...context, width: context.width - 26, preserveLines: true});
    paragraphs.push(new Paragraph({
      indent: {left: 430, hanging: 430},
      children: [new TextRun({text: label + '　', bold: true, font}), ...runs],
    }));
  }
  return paragraphs;
}

async function convertTable(node, context) {
  const rows = [];
  const columns = Math.max(1, ...[...node.rows].map(row => [...row.cells].reduce((total, cell) => total + cell.colSpan, 0)));
  const columnWidth = Math.floor(context.width * 15 / columns);
  for (const row of node.rows) {
    const children = [];
    for (const cell of row.cells) {
      const width = columnWidth * cell.colSpan;
      const contents = await toBlocks(cell, {...context, width: Math.max(24, Math.floor(width / 15) - 12), bold: context.bold || cell.matches('th'), preserveLines: true});
      children.push(new TableCell({
        width: {size: width, type: WidthType.DXA},
        columnSpan: cell.colSpan === 1 ? undefined : cell.colSpan,
        rowSpan: cell.rowSpan === 1 ? undefined : cell.rowSpan,
        shading: cell.matches('th') ? {fill: 'EAF0EB'} : undefined,
        margins: {top: 60, right: 85, bottom: 60, left: 85},
        children: contents.length ? contents : [new Paragraph('')],
      }));
    }
    if (children.length) rows.push(new TableRow({children, tableHeader: row.parentElement.matches('thead')}));
  }
  return new Table({
    rows, layout: TableLayoutType.FIXED, width: {size: columns * columnWidth, type: WidthType.DXA},
    columnWidths: Array(columns).fill(columnWidth),
  });
}

async function paragraphNode(node, context) {
  const heading = node.matches('h1,h2,h3,h4,h5,h6,figcaption,dt');
  const pictures = node.matches('.exam-image-row') ? node.querySelectorAll('img').length : 0;
  const runs = await inlineRuns(node.childNodes, {
    ...context,
    width: pictures > 1 ? Math.floor((context.width - 8) / pictures) : context.width,
    preserveLines: true,
    bold: context.bold || heading,
  });
  if (!runs.length || (!node.textContent.trim() && !node.querySelector('img,br'))) return [];
  return [new Paragraph({
    children: runs,
    keepNext: heading,
    spacing: heading ? {...singleLine, before: 110, after: 70} : undefined,
    alignment: pictures ? AlignmentType.CENTER : undefined,
  })];
}

async function toBlocks(container, context) {
  const result = [];
  let inline = [];
  async function flushInline() {
    if (inline.some(node => node.textContent.trim() || (isElement(node) && (node.matches('br') || node.querySelector('img,br'))))) {
      const children = await inlineRuns(inline, context);
      if (children.length) result.push(new Paragraph({children}));
    }
    inline = [];
  }

  for (const node of container.childNodes) {
    if (isIgnored(node, context.mode)) continue;
    if (!isElement(node) || !node.matches(blockSelector)) {
      inline.push(node);
      continue;
    }
    await flushInline();
    if (node.matches('table')) result.push(await convertTable(node, context));
    else if (node.matches('ol,ul')) result.push(...await convertList(node, context));
    else if (node.matches('img')) {
      result.push(new Paragraph({alignment: AlignmentType.CENTER, children: [await imageRun(node, context)]}));
    } else if (node.matches('.exam-lines,.exam-image-row,p,figcaption,h1,h2,h3,h4,h5,h6,dt,dd')) {
      result.push(...await paragraphNode(node, context));
    } else {
      result.push(...await toBlocks(node, context));
    }
  }
  await flushInline();
  return result;
}

async function convertHtml(html, context, solutions) {
  const template = document.createElement('template');
  template.innerHTML = html;
  if (!solutions) return toBlocks(template.content, context);

  const figures = template.content.querySelectorAll('.original > figure');
  const questions = template.content.querySelectorAll('.original > .exam-question, .original > .exam-single');
  if (questions.length !== solutions.length) throw new Error('題目與詳解數量不符。');
  const paragraphs = [];
  let questionIndex = 0;
  for (const figure of figures) {
    paragraphs.push(...await toBlocks(figure, context));
    if (!figure.matches('.exam-question,.exam-single')) continue;
    const solution = solutions[questionIndex++];
    paragraphs.push(new Paragraph({
      children: [new TextRun({text: `${solution.label} 答案與詳解`, bold: true, font})],
      keepNext: true,
      spacing: {...singleLine, before: 100, after: 60},
    }));
    paragraphs.push(...await convertHtml(solution.html, {...context, mode: 'solution'}));
  }
  return paragraphs;
}

export async function createWorksheet({title, teacher, questionCount, sections}) {
  const children = [
    new Paragraph({text: title, heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, keepNext: true}),
    new Paragraph({
      text: '班級＿＿＿＿　座號＿＿＿＿　姓名＿＿＿＿＿＿　成績＿＿＿＿',
      keepNext: true,
    }),
    new Paragraph({
      text: `共 ${questionCount} 題${teacher ? '　教師版' : ''}`,
      spacing: {...singleLine, after: 110},
      keepNext: true,
    }),
  ];
  const context = {images: new Map(), width: pageContentWidth, mode: 'question'};
  for (const section of sections) {
    children.push(new Paragraph({text: section.label, heading: HeadingLevel.HEADING_1, keepNext: true}));
    children.push(...await convertHtml(section.html, context, teacher ? section.solutions : undefined));
  }
  const file = new Document({
    title,
    styles: {
      default: {
        document: {run: {font, size: fontSize}, paragraph: {spacing: {...singleLine, after: 60}}},
        title: {run: {font, size: fontSize, bold: true}, paragraph: {spacing: {...singleLine, after: 60}}},
        heading1: {run: {font, size: fontSize, bold: true, color: '215845'}, paragraph: {spacing: {...singleLine, before: 180, after: 95}}},
      },
    },
    sections: [{properties: {page: {size: page, margin}}, children}],
  });
  return Packer.toBlob(file);
}

export async function queryWithTable(db, table, schema, query) {
  try {
    return await query();
  } catch (error) {
    if (!String(error).includes(`no such table: ${table}`) &&
        !String(error).includes(`no such table: main.${table}`)) throw error;
    await db.prepare(schema).run();
    return query();
  }
}

export function recordPageVisit(db, section) {
  const table = section === 'bct-cap' ? 'bct_site_visits' : 'site_visits';
  const increment = db.prepare(`
    INSERT INTO ${table} (id, total) VALUES (1, 1)
    ON CONFLICT (id) DO UPDATE SET total = total + 1
    RETURNING total
  `);
  return queryWithTable(db, table, `
    CREATE TABLE IF NOT EXISTS ${table} (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      total INTEGER NOT NULL CHECK (total >= 0)
    )
  `, () => increment.first('total'));
}

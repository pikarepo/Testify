/** Print MANIFEST.json table counts as tab-separated lines. */
const file = process.argv[2];
if (!file) throw new Error('usage: bun manifest-tables.ts <MANIFEST.json>');

const manifest = JSON.parse(await Bun.file(file).text()) as { tables?: Record<string, number> };
const entries = Object.entries(manifest.tables ?? {});
if (entries.length === 0) throw new Error(`no tables in ${file}`);

for (const [table, count] of entries) {
  console.log(`${table}\t${count}`);
}

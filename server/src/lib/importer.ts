import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { q, q1, run, tx, type Row } from '../db.js';
import { HttpError } from './http.js';
import { audit, getConfig, nowIso, uuid } from './core.js';

export interface ParsedRow {
  line: number;
  bib: string;
  name: string;
  team: string;
  laps: number;
  error?: string;
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const HEADERS: Record<string, 'bib' | 'name' | 'team' | 'laps'> = {
  dossard: 'bib', bib: 'bib', numero: 'bib',
  nom: 'name', name: 'name', coureur: 'name',
  equipe: 'team', team: 'team',
  boucles: 'laps', bouclesvisees: 'laps', objectif: 'laps', targetlaps: 'laps',
};

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if ('result' in v) return cellText((v as { result: ExcelJS.CellValue }).result);
    if ('richText' in v) return (v as { richText: { text: string }[] }).richText.map((t) => t.text).join('');
    if ('text' in v) return String((v as { text: unknown }).text ?? '');
    if (v instanceof Date) return v.toISOString();
    return '';
  }
  return String(v).trim();
}

export async function parseWorkbook(buffer: Buffer): Promise<ParsedRow[]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch {
    throw new HttpError(400, 'Fichier Excel illisible.');
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new HttpError(400, 'Fichier Excel illisible.');
  const cols: Partial<Record<'bib' | 'name' | 'team' | 'laps', number>> = {};
  ws.getRow(1).eachCell((cell, n) => {
    const key = HEADERS[norm(cellText(cell.value))];
    if (key && cols[key] === undefined) cols[key] = n;
  });
  if (!cols.bib || !cols.name) throw new HttpError(400, 'Colonnes introuvables : « Dossard » et « Nom » sont obligatoires.');
  const rows: ParsedRow[] = [];
  const total = ws.rowCount;
  if (total - 1 > 500) throw new HttpError(400, 'Maximum 500 lignes par fichier.');
  for (let i = 2; i <= total; i++) {
    const row = ws.getRow(i);
    const get = (c?: number) => (c ? cellText(row.getCell(c).value) : '');
    const bib = get(cols.bib), name = get(cols.name), team = get(cols.team), lapsRaw = get(cols.laps);
    if (!bib && !name && !team && !lapsRaw) continue;
    let laps = 1;
    let error: string | undefined;
    if (lapsRaw) {
      const n = Number(lapsRaw.replace(',', '.'));
      if (!Number.isInteger(n) || n < 1 || n > 10) error = 'Boucles visées : entier entre 1 et 10.';
      else laps = n;
    }
    if (!bib) error ??= 'Dossard manquant.';
    else if (bib.length > 12) error ??= 'Dossard trop long (12 caractères max).';
    if (name.length < 2 || name.length > 100) error ??= 'Nom : 2 à 100 caractères.';
    if (team.length > 80) error ??= 'Équipe : 80 caractères max.';
    rows.push({ line: i, bib, name, team, laps, error });
  }
  if (!rows.length) throw new HttpError(400, 'Le fichier ne contient aucun coureur.');
  return rows;
}

export interface PlanRow extends ParsedRow {
  action: 'create' | 'update' | 'skip' | 'error';
  message?: string;
}

export function planImport(rows: ParsedRow[], existing: 'skip' | 'update'): PlanRow[] {
  const cfg = getConfig();
  const seen = new Map<string, number>();
  const plan: PlanRow[] = rows.map((r) => {
    if (r.error) return { ...r, action: 'error', message: r.error };
    if (seen.has(r.bib)) return { ...r, action: 'error', message: `Dossard en double dans le fichier (ligne ${seen.get(r.bib)}).` };
    seen.set(r.bib, r.line);
    const ex = q1('SELECT id FROM runners WHERE bib = ?', r.bib);
    if (!ex) return { ...r, action: 'create' };
    return existing === 'update' ? { ...r, action: 'update', message: 'Fiche existante mise à jour.' } : { ...r, action: 'skip', message: 'Dossard existant ignoré.' };
  });

  // Contrôle de la composition finale des équipes touchées
  const teams = new Map<string, Set<string>>();
  const membersOf = (t: string) => {
    if (!teams.has(t)) teams.set(t, new Set(q('SELECT bib FROM runners WHERE team_name = ?', t).map((x) => x.bib)));
    return teams.get(t)!;
  };
  const touched = new Set<string>();
  for (const p of plan) {
    if (p.action === 'create' || p.action === 'update') {
      if (p.action === 'update') {
        const cur = q1('SELECT team_name FROM runners WHERE bib = ?', p.bib);
        if (cur?.team_name) { membersOf(cur.team_name).delete(p.bib); touched.add(cur.team_name); }
      }
      if (p.team) { membersOf(p.team).add(p.bib); touched.add(p.team); }
    }
  }
  for (const t of touched) {
    const n = membersOf(t).size;
    if (n === 0) continue;
    if (n < cfg.team_min || n > cfg.team_max) {
      for (const p of plan) {
        if ((p.action === 'create' || p.action === 'update') && p.team === t) {
          p.action = 'error';
          p.message = `Équipe « ${t} » : ${n} membre(s), il en faut de ${cfg.team_min} à ${cfg.team_max}.`;
        }
      }
    }
  }
  return plan;
}

export function applyImport(plan: PlanRow[], actorId: string) {
  if (plan.some((p) => p.action === 'error')) throw new HttpError(400, 'Des erreurs bloquent l’import : corrige le fichier.');
  return tx(() => {
    let created = 0, updated = 0;
    for (const p of plan) {
      const participation = p.team ? 'team' : 'solo';
      const team = p.team || null;
      if (p.action === 'create') {
        run(
          'INSERT INTO runners (id, bib, name, participation, team_name, target_laps, created_at) VALUES (?,?,?,?,?,?,?)',
          uuid(), p.bib, p.name, participation, team, p.laps, nowIso(),
        );
        created++;
      } else if (p.action === 'update') {
        run('UPDATE runners SET name = ?, participation = ?, team_name = ?, target_laps = ? WHERE bib = ?', p.name, participation, team, p.laps, p.bib);
        updated++;
      }
    }
    const result = { created, updated, skipped: plan.filter((p) => p.action === 'skip').length };
    audit(actorId, 'runners.import', 'runner', null, undefined, result);
    return result;
  });
}

export async function buildTemplate(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Coureurs');
  ws.columns = [
    { header: 'Dossard', key: 'bib', width: 12 },
    { header: 'Nom', key: 'name', width: 30 },
    { header: 'Équipe', key: 'team', width: 24 },
    { header: 'Boucles', key: 'laps', width: 12 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.addRows([
    { bib: '201', name: 'Camille Martin', team: '', laps: 5 },
    { bib: '202', name: 'Alex Durand', team: 'Les Foulées', laps: 6 },
    { bib: '203', name: 'Sam Petit', team: 'Les Foulées', laps: 6 },
  ]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Chargement au démarrage : crée les dossards absents, ne modifie jamais l'existant. */
export async function loadRunnersFromFile(explicit?: string, runnersFile = process.env.RUNNERS_IMPORT_FILE): Promise<void> {
  const candidates = [explicit, runnersFile, './coureurs-import.xlsx', '../coureurs-import.xlsx']
    .filter((x): x is string => !!x).map((p) => path.resolve(p));
  const file = candidates.find((p) => fs.existsSync(p));
  if (!file) {
    console.log('[import] aucun fichier coureurs-import.xlsx trouvé, chargement ignoré.');
    return;
  }
  let rows: ParsedRow[];
  try {
    rows = await parseWorkbook(fs.readFileSync(file));
  } catch (e) {
    console.warn(`[import] ${file} : ${(e as Error).message}`);
    return;
  }
  let created = 0, present = 0;
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.error || seen.has(r.bib)) { console.warn(`[import] ligne ${r.line} ignorée : ${r.error ?? 'dossard en double'}`); continue; }
    seen.add(r.bib);
    const res = run(
      `INSERT INTO runners (id, bib, name, participation, team_name, target_laps, created_at) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(bib) DO NOTHING`,
      uuid(), r.bib, r.name, r.team ? 'team' : 'solo', r.team || null, r.laps, nowIso(),
    );
    if (Number(res.changes)) created++; else present++;
  }
  console.log(`[import] Coureurs importés depuis ${file} : ${created} créé(s), ${present} déjà présent(s).`);
}

export type { Row };

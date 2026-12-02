#!/usr/bin/env node
/**
 * Nén file .GLB mới cho Showroom WebGL (Meshopt + WebP <= 2048px)
 * mà KHÔNG phá vỡ skeleton, animation clips hay hierarchy của nhân vật biến hình!
 *
 * Cách dùng:
 *   npm run optimize-glb -- public/models/optimus.glb
 *   npm run optimize-glb -- raw/megatron.glb public/models/megatron.glb
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
  console.log('Cách dùng: npm run optimize-glb -- <input.glb> [output.glb]');
  console.log('Ví dụ:     npm run optimize-glb -- public/models/optimus.glb');
  process.exit(args.length === 0 ? 1 : 0);
}

const inputPath = path.resolve(args[0]);
const outputPath = path.resolve(args[1] || args[0]);

if (!fs.existsSync(inputPath)) {
  console.error(`Không tìm thấy file: ${inputPath}`);
  process.exit(1);
}

const beforeBytes = fs.statSync(inputPath).size;
const backupDir = path.resolve('scripts', '.glb-backups');
fs.mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupName = `${path.basename(inputPath, path.extname(inputPath))}_${stamp}${path.extname(inputPath)}`;
const backupPath = path.join(backupDir, backupName);
fs.copyFileSync(inputPath, backupPath);

const tempOut = `${outputPath}.tmp.glb`;
fs.mkdirSync(path.dirname(outputPath), { recursive: true });

console.log(`Đã sao lưu bản gốc -> ${path.relative(process.cwd(), backupPath)}`);
console.log(`Đang nén Meshopt + WebP (giữ nguyên toàn bộ xương & animation)...`);

const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const cliArgs = [
  '-y',
  '@gltf-transform/cli',
  'optimize',
  inputPath,
  tempOut,
  '--compress',
  'meshopt',
  '--texture-compress',
  'webp',
  '--texture-size',
  '2048',
  '--simplify',
  'false',
  '--join',
  'false',
  '--flatten',
  'false',
  '--palette',
  'false',
  '--instance',
  'false',
  '--weld',
  'false',
  '--resample',
  'false',
];

const res = spawnSync(npxCmd, cliArgs, { stdio: 'inherit', shell: process.platform === 'win32' });
if (res.status !== 0 || !fs.existsSync(tempOut)) {
  if (fs.existsSync(tempOut)) fs.unlinkSync(tempOut);
  console.error('Nén GLB thất bại. Bản gốc vẫn được giữ nguyên.');
  process.exit(res.status || 1);
}

fs.renameSync(tempOut, outputPath);
const afterBytes = fs.statSync(outputPath).size;
const savedPct = beforeBytes > 0 ? ((1 - afterBytes / beforeBytes) * 100).toFixed(1) : '0.0';

console.log(
  `Hoàn tất: ${path.relative(process.cwd(), outputPath)} | ${(beforeBytes / 1048576).toFixed(2)} MB -> ${(afterBytes / 1048576).toFixed(2)} MB (giảm ${savedPct}%)`
);

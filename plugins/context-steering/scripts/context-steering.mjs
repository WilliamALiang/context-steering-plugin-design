#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import {
  loadCheckpoint,
  normalizeCheckpoint,
  readJsonFile,
  validateCheckpoint,
  writeCheckpoint
} from './checkpoint-lib.mjs';

function parseArgs(argv) {
  if (argv[0] === '--help' || argv[0] === '-h') {
    return { help: true };
  }

  const [command, ...rest] = argv;
  const options = { command };

  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === '--input') {
      options.input = requireValue(rest, index, arg);
      index += 1;
    } else if (arg === '--workspace') {
      options.workspace = requireValue(rest, index, arg);
      index += 1;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

function requireValue(args, index, name) {
  const value = args[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${name}`);
  }
  return value;
}

function usage() {
  return [
    'Usage:',
    '  node scripts/context-steering.mjs write --input <checkpoint-input.json> --workspace <workspace>',
    '  node scripts/context-steering.mjs load --workspace <workspace> [--json]',
    '  node scripts/context-steering.mjs validate --input <checkpoint-input.json>'
  ].join('\n');
}

function requireOption(options, name) {
  if (!options[name]) {
    throw new Error(`Missing required option --${name}`);
  }
  return options[name];
}

export function run(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help || !options.command) {
    return usage();
  }

  if (options.command === 'write') {
    const inputPath = requireOption(options, 'input');
    const workspace = requireOption(options, 'workspace');
    const raw = readJsonFile(inputPath);
    const checkpoint = normalizeCheckpoint(raw, { workspace: raw.source?.workspace });
    const paths = writeCheckpoint(workspace, checkpoint);
    return `Wrote Context Steering checkpoint\nJSON: ${paths.jsonPath}\nMarkdown: ${paths.markdownPath}\n`;
  }

  if (options.command === 'load') {
    const workspace = requireOption(options, 'workspace');
    const checkpoint = loadCheckpoint(workspace);
    if (options.json) {
      return `${JSON.stringify(checkpoint, null, 2)}\n`;
    }
    return `${checkpoint.restorePrompt}\n`;
  }

  if (options.command === 'validate') {
    const inputPath = requireOption(options, 'input');
    const checkpoint = normalizeCheckpoint(readJsonFile(inputPath));
    validateCheckpoint(checkpoint);
    return 'Context Steering checkpoint input is valid\n';
  }

  throw new Error(`Unknown command: ${options.command}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.stdout.write(run());
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

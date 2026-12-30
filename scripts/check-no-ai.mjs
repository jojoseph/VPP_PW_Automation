// Fails if the framework contains an AI package, service address or API key name.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const packages =
  /"(?:node_modules\/)?(?:@anthropic-ai\/|@google\/gen|@langchain\/|@ai-sdk\/|@openrouter\/|@mistralai\/|openai"|ai"|ollama"|langchain"|cohere-ai"|groq-sdk"|llamaindex")/i;
const services =
  /api\.anthropic\.com|api\.openai\.com|openrouter\.ai|generativelanguage\.googleapis|localhost:11434|(?:ANTHROPIC|OPENAI|OPENROUTER|GEMINI|MISTRAL)_API_KEY/i;

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter((file) => /\.(ts|mjs|js|json|ya?ml|example)$/.test(file))
  // Git still lists a deleted file until the change is committed.
  .filter((file) => file !== 'scripts/check-no-ai.mjs' && existsSync(file));

const problems = files.flatMap((file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .map((line, index) => ({ line, place: `${file}:${index + 1}` }))
    .filter(
      ({ line }) => services.test(line) || (/package.*\.json$/.test(file) && packages.test(line)),
    )
    .map(({ line, place }) => `${place} ${line.trim()}`),
);

if (problems.length > 0) {
  console.error(`AI dependency found:\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`No AI dependency found in ${files.length} files.`);

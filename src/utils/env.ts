import { environments, type Environment } from '../../environments';

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}. See .env.example.`);
  }
  return value;
}

export function getEnvironment(name: string): Environment {
  if (!Object.hasOwn(environments, name)) {
    const known = Object.keys(environments).join(', ');
    throw new Error(`Unknown environment "${name}". Known environments: ${known}.`);
  }
  return environments[name];
}

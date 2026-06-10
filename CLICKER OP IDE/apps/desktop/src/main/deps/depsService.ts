/**
 * Dependency assistance — PRD §"DEPENDENCY MANAGEMENT". Detects which
 * package managers a workspace uses (npm/pnpm/yarn, pip/poetry, maven,
 * gradle, cargo, go mod, composer) and produces a list of one-click
 * actions (Install / Update / Audit / Outdated etc.) that the renderer
 * surfaces as buttons. Actions are executed through the run pipeline so
 * output streams to the same execution panel.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { DependencyAction, PackageManagerKind } from '@clicker/shared';
import { getWorkspaceRoot } from '../fs/fsService';

function has(rel: string): boolean {
  const root = getWorkspaceRoot();
  return root ? existsSync(join(root, rel)) : false;
}

export function detect(): { managers: PackageManagerKind[]; actions: DependencyAction[] } {
  const managers: PackageManagerKind[] = [];
  const actions: DependencyAction[] = [];

  // Node — pick the manager based on the lockfile actually present.
  if (has('package.json')) {
    let mgr: PackageManagerKind = 'npm';
    if (has('pnpm-lock.yaml')) mgr = 'pnpm';
    else if (has('yarn.lock')) mgr = 'yarn';
    managers.push(mgr);
    const cmd = (verb: string) => `${mgr} ${verb}`;
    actions.push({ id: `${mgr}-install`, label: `${mgr} install`, command: cmd('install'), manager: mgr, description: 'Install all declared dependencies' });
    actions.push({ id: `${mgr}-update`, label: `${mgr} update`, command: cmd('update'), manager: mgr, description: 'Update dependencies to the latest allowed versions' });
    actions.push({ id: `${mgr}-outdated`, label: `${mgr} outdated`, command: cmd('outdated'), manager: mgr, description: 'List packages with newer versions available' });
    if (mgr === 'npm')
      actions.push({ id: 'npm-audit', label: 'npm audit', command: 'npm audit', manager: 'npm', description: 'Scan for known vulnerabilities' });
  }

  // Python.
  if (has('pyproject.toml') && (has('poetry.lock') || /poetry/.test(safeRead('pyproject.toml')))) {
    managers.push('poetry');
    actions.push({ id: 'poetry-install', label: 'poetry install', command: 'poetry install', manager: 'poetry' });
    actions.push({ id: 'poetry-update', label: 'poetry update', command: 'poetry update', manager: 'poetry' });
    actions.push({ id: 'poetry-show-outdated', label: 'poetry show -o', command: 'poetry show -o', manager: 'poetry' });
  } else if (has('requirements.txt') || has('pyproject.toml')) {
    managers.push('pip');
    if (has('requirements.txt')) {
      actions.push({ id: 'pip-install-r', label: 'pip install -r requirements.txt', command: 'pip install -r requirements.txt', manager: 'pip' });
    } else {
      actions.push({ id: 'pip-install-e', label: 'pip install -e .', command: 'pip install -e .', manager: 'pip' });
    }
    actions.push({ id: 'pip-list-outdated', label: 'pip list --outdated', command: 'pip list --outdated', manager: 'pip' });
  }

  // Maven / Gradle.
  if (has('pom.xml')) {
    managers.push('maven');
    actions.push({ id: 'mvn-install', label: 'mvn install', command: 'mvn install', manager: 'maven' });
    actions.push({ id: 'mvn-test', label: 'mvn test', command: 'mvn test', manager: 'maven' });
    actions.push({ id: 'mvn-clean', label: 'mvn clean', command: 'mvn clean', manager: 'maven' });
  }
  if (has('build.gradle') || has('build.gradle.kts')) {
    managers.push('gradle');
    actions.push({ id: 'gradle-build', label: 'gradle build', command: 'gradle build', manager: 'gradle' });
    actions.push({ id: 'gradle-test', label: 'gradle test', command: 'gradle test', manager: 'gradle' });
  }

  // Cargo.
  if (has('Cargo.toml')) {
    managers.push('cargo');
    actions.push({ id: 'cargo-build', label: 'cargo build', command: 'cargo build', manager: 'cargo' });
    actions.push({ id: 'cargo-update', label: 'cargo update', command: 'cargo update', manager: 'cargo' });
    actions.push({ id: 'cargo-test', label: 'cargo test', command: 'cargo test', manager: 'cargo' });
  }

  // Go.
  if (has('go.mod')) {
    managers.push('go-mod');
    actions.push({ id: 'go-mod-tidy', label: 'go mod tidy', command: 'go mod tidy', manager: 'go-mod' });
    actions.push({ id: 'go-mod-download', label: 'go mod download', command: 'go mod download', manager: 'go-mod' });
  }

  // Composer (PHP).
  if (has('composer.json')) {
    managers.push('composer');
    actions.push({ id: 'composer-install', label: 'composer install', command: 'composer install', manager: 'composer' });
    actions.push({ id: 'composer-update', label: 'composer update', command: 'composer update', manager: 'composer' });
  }

  if (managers.length === 0) managers.push('unknown');
  return { managers, actions };
}

function safeRead(rel: string): string {
  try {
    const root = getWorkspaceRoot();
    if (!root) return '';
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('node:fs') as typeof import('node:fs');
    return fs.readFileSync(join(root, rel), 'utf8');
  } catch {
    return '';
  }
}

// Local sample learning only. No project writes.
import { readFileSync } from 'node:fs';
import { skillDir, current, listSkills, updateSkill } from './creative-skills.mjs';
import { mediaFile } from './story-media.mjs';
const [action = 'pending', target] = process.argv.slice(2);
try {
  if (action === 'pending') {
    const rows = listSkills().filter((s) => !s.disabled && s.samples.some((a) => a.state === 'pending'));
    const s = target ? rows.find((r) => r.id === target) : rows.length === 1 ? rows[0] : null;
    console.log(
      JSON.stringify(
        s
          ? {
              id: s.id,
              revision: s.revision,
              name: s.path,
              goal: current(s).goal,
              experience: current(s).rules,
              activeRules: current(s).rules.map((r) => r.text),
              samples: s.samples
                .filter((a) => a.state === 'pending')
                .map((a) => ({ ...a, path: mediaFile(skillDir, a.id).path })),
            }
          : { choices: rows.map((r) => ({ id: r.id, name: r.path })) },
      ),
    );
  } else if (action === 'analysis') {
    const { id, revision, sample, analysis, rules, ideas, results } = JSON.parse(readFileSync(0, 'utf8'));
    const s = updateSkill({ action, id, revision, sample, analysis, rules, ideas, results });
    console.log(
      JSON.stringify({
        revision: s.revision,
        version: s.versions.length,
        active: current(s).rules.length,
        ideas: s.candidates.length,
      }),
    );
  } else throw Error('仅支持 pending、analysis');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}

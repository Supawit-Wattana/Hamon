// Pi extension: pi --extension /path/to/overdrive/hooks/pi-guardrail.js
import { localPath, plainPath, registerGuardrail } from './pi-family-guardrail.mjs';

export default function overdrive(pi) {
  registerGuardrail(pi, ({ toolName, input }) => {
    if (toolName !== 'edit' && toolName !== 'write') return;
    if (!plainPath(input?.path)) return [];
    // Pi's built-in write/edit tools strip one @ mention marker.
    try {
      const path = localPath(input.path.replace(/^@/, ''));
      return plainPath(path) ? [path] : [];
    } catch {
      return [];
    }
  });
}

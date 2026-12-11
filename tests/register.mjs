import { registerHooks } from "node:module";
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (original) {
      if (specifier.startsWith(".") || specifier.startsWith("file:")) {
        try {
          return nextResolve(specifier + ".ts", context);
        } catch {}
      }
      throw original;
    }
  },
});

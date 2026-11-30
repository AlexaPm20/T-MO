// El motor del frontend usa imports sin extensión (Vite los resuelve). Node ESM no; este loader añade .js
// únicamente para módulos relativos del propio proyecto.
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context)
  } catch (error) {
    if (specifier.startsWith('.') && !/\.(?:mjs|cjs|js|json)$/.test(specifier)) {
      return next(`${specifier}.js`, context)
    }
    throw error
  }
}

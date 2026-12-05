// COPG (Apache-2.0): xDL (MIT, bundled with ShadowHook) plus a prefix lookup over .symtab, which
// LSPlant needs for ART symbols carrying build-specific suffixes (for example ".__uniq.<hash>").
// xdl.c is compiled here instead of in shadowhook_static so this file can reach its internals.
#include "xdl.c"

void *copg_xdl_dsym_prefix(void *handle, const char *prefix) {
  if (NULL == handle || NULL == prefix || '\0' == prefix[0]) return NULL;
  xdl_t *self = (xdl_t *)handle;
  if (!self->symtab_try_load) {
    self->symtab_try_load = true;
    if (0 != xdl_symtab_load(self)) return NULL;
  }
  if (NULL == self->symtab) return NULL;
  for (size_t i = 0; i < self->symtab_cnt; i++) {
    ElfW(Sym) *sym = self->symtab + i;
    if (!XDL_SYMTAB_IS_EXPORT_SYM(sym->st_shndx)) continue;
    if (sym->st_name >= self->strtab_sz) continue;
    if (!xdl_util_starts_with(self->strtab + sym->st_name, prefix)) continue;
    return (void *)(self->load_bias + sym->st_value);
  }
  return NULL;
}

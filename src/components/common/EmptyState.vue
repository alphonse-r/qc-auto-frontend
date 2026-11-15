<template>
  <!--
    Une zone vide dit pourquoi elle est vide, et propose l'action utile (regles.md,
    section 7) : le message et l'action sont donnés par l'écran.
  -->
  <div class="empty">
    <p><slot /></p>
    <slot name="action" />
  </div>
</template>

<style scoped>
.empty {
  color: var(--color-text-muted);
  padding: 12px 0;
}
</style>

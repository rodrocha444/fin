// src/i18n/schema.ts — Tipo utilitário que garante 100% de paridade de chaves entre pt-BR e en
export type DeepStringify<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepStringify<T[K]>
}

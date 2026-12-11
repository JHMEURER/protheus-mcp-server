/**
 * O modelo não precisa do CNPJ completo para analisar crédito ou estoque.
 * Mantém só o suficiente para diferenciar matriz e filial de um mesmo cliente.
 *
 * 12345678000190 -> 12.345.***\/0001-**
 * 12345678909    -> ***.456.789-**
 */
export function mascararDocumento(doc: string): string {
  const d = doc.replace(/\D/g, '');
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.***/${d.slice(8, 12)}-**`;
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  return d ? '***' : '';
}

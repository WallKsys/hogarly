/**
 * ¿Los reintegros (con el nuevo) superan lo que costó la compra? Todo en positivo. Solo avisa: lo que
 * ya se devolvió puede incluir cosas que no estaban en el total (un envío), así que no bloquea.
 */
export function refundExceeds(originalTotal: number, refunds: number[], newRefund: number): boolean {
  return refunds.reduce((sum, r) => sum + r, 0) + newRefund > originalTotal;
}

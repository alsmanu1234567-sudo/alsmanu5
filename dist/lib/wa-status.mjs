// Baileys proto.WebMessageInfo.Status: ERROR=0, PENDING=1, SERVER_ACK=2,
// DELIVERY_ACK=3, READ=4, PLAYED=5. Public ack is a separate 0..4 scale.
export function publicAckFromWhatsApp(status) {
  if(typeof status!=='number'||!Number.isInteger(status)||status<1||status>5)return 0;
  return status-1;
}

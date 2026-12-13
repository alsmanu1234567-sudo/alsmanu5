// services/reply-poll-result.mjs — [POLL-RESULT v8.99.16]
// ═══════════════════════════════════════════════════════════════════════════════
// النوع الوحيد القابل للتنفيذ من «الباقي» — لقطة نتيجة تصويت.
//
// ⚠️ لماذا relayMessage لا sendMessage:
// generateWAMessageContent لا يعرف مفتاح pollResult (صفر مطابقة).
// لكن proto يملك الرسالة كاملة:
//   Message.pollResultSnapshotMessage  (سطر 165799)
//   PollResultSnapshotMessage { name, pollVotes[] , pollType }  (سطر 186315)
//   PollVoteSnapshot { option, optionVoteCount }                (سطر 195853)
// ⇒ نبني الكائن يدوياً ونرسله بـ relayMessage — نفس أسلوب الكاروسيل
//   (الذي أثبت نجاحه).
//
// الاستخدام العملي: تقرير تصويت خارجي أو استفتاء أُجري يدوياً.
// ═══════════════════════════════════════════════════════════════════════════════

function str(value, max, label, { required = false } = {}) {
  const text = value === undefined || value === null ? '' : String(value).trim();
  if (required && !text) throw new Error(label + ' مطلوب');
  if (text.length > max) throw new Error(`${label} أطول من ${max} حرفاً`);
  return text;
}

function parseJson(raw, label) {
  if (typeof raw === 'object' && raw !== null) return raw;
  try { return JSON.parse(String(raw || '{}')); }
  catch { throw new Error(label + ' غير صالح (JSON)'); }
}

export function validatePollResult(raw) {
  const cfg = parseJson(raw, 'بيانات نتيجة التصويت');
  const name = str(cfg.name ?? cfg.question ?? cfg.title, 255, 'سؤال التصويت', { required: true });
  const rawVotes = Array.isArray(cfg.options) ? cfg.options : Array.isArray(cfg.votes) ? cfg.votes : [];
  if (rawVotes.length < 2) throw new Error('أضف خيارين على الأقل');
  if (rawVotes.length > 12) throw new Error('الحد 12 خياراً');
  const options = rawVotes.map((entry, i) => {
    const label = `الخيار ${i + 1}`;
    if (typeof entry === 'string') return { option: str(entry, 100, label, { required: true }), votes: 0 };
    const option = str(entry?.option ?? entry?.label ?? entry?.name, 100, label, { required: true });
    const votes = Math.max(0, Math.min(1000000, Math.trunc(Number(entry?.votes ?? entry?.count ?? entry?.voteCount) || 0)));
    return { option, votes };
  });
  if (new Set(options.map((o) => o.option)).size !== options.length) throw new Error('لا تكرّر الخيارات');
  const totalVotes = options.reduce((sum, o) => sum + o.votes, 0);
  // pollType: 0 = تصويت عادي · 1 = اختبار (quiz)
  const pollType = cfg.quiz === true || Number(cfg.pollType) === 1 ? 1 : 0;
  return { name, options, totalVotes, pollType };
}

/** الشكل الخام الذي يفهمه proto.Message.PollResultSnapshotMessage */
export function pollResultProto(cfg) {
  return {
    pollResultSnapshotMessage: {
      name: cfg.name,
      pollVotes: cfg.options.map((o) => ({
        option: o.option,
        optionVoteCount: o.votes,
      })),
      ...(cfg.pollType ? { pollType: cfg.pollType } : {}),
    },
  };
}

/** البديل النصي: أشرطة نسب بصرية */
export function pollResultFallback(cfg) {
  const total = cfg.totalVotes || 1;
  const lines = [`📊 ${cfg.name}`, `إجمالي الأصوات: ${cfg.totalVotes}`, ''];
  for (const o of cfg.options) {
    const pct = Math.round((o.votes / total) * 100);
    const bars = Math.round(pct / 10);
    lines.push(`${o.option}: ${o.votes} (${pct}%) ${'█'.repeat(bars)}${'░'.repeat(10 - bars)}`);
  }
  return lines.join('\n');
}

export function describePollResult(raw) {
  const cfg = validatePollResult(raw);
  return {
    type: 'poll_result',
    ok: true,
    summary: `${cfg.options.length} خيارات · ${cfg.totalVotes} صوت · ${cfg.pollType === 1 ? 'اختبار' : 'تصويت'}`,
  };
}

# vendor/ — مجلد بصري فقط

> 🗑️ **حُذف `baileys-native-14f42c.tgz` (7.0.0-rc14) في v8.98.17**
> لأنه لم يكن يُستخدم من أي سطر في المشروع (تحقق greps شامل)،
> و**نسخة المكتبة الفعلية تأتي من registry.npmjs.org عبر package.json = 7.2.1**.

لا تضع أي نسخة من Baileys هنا. النسخة الوحيدة المعتمدة:
`package.json → dependencies["@whiskeysockets/baileys"] = "7.2.1"`

وللتحقق: `grep BAILEYS-VERIFY` في سجل الإقلاع، أو افتح /healthz.

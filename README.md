# paldose-approved

صفحة عرض (قراءة فقط) لكل أكواد بالدوز اللي حكمها **معتمد ١٠٠٪** في موقع الفرز.

- الصفحة: https://drmohx1.github.io/paldose-approved/
- البيانات: `data.json` — يُبنى من Firestore (مشروع `paldose-sort`، collection `verdicts`، `cat = approved`)
  + `paldose-packs/paldose.json` (الاسم، الشركة، رابط الصورة) + `paldose-review/drugs-mini.json` (المادة الفعالة، الشكل، العدد، السعر).
- التحديث: GitHub Action يومي `refresh-approved` (٠٦:٠٠ القاهرة) يعيد بناء `data.json` ويرفع الـ commit،
  وكمان wake يومي عند الوكيل بيتأكد من العدد ويبلّغ بالتغيير.
- `manual-approved.json`: أكواد اعتمدها محمد بالشات خارج تطبيق الريفو — `build.mjs` بيضيفها فوق أحكام Firestore في كل بناء، فما بتنشال.
- لا تُعدَّل الصور ولا تُضاف: الصفحة تقرأ روابط الصور الموجودة بس.

بناء يدوي: `node scripts/build.mjs` ثم commit لـ `data.json`.

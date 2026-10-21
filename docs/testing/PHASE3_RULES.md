# قوانین مشترک فاز ۳ (اجباری برای همهٔ مراحل)

1. فقط محیط لوکال. به DB/Redis/URL استیج یا production دست نزن.
2. دستور مخرب ممنوع: migrate reset/deploy روی DB مشترک، drop، truncate، flushall، حذف داده‌ای که پیشوند QA/__qa_test__ ندارد.
3. کد production را تغییر نده. باگ پیدا کردی: تست را درست بنویس و باگ را در گزارش ثبت کن. اگر مجبور به skip شدی: test.skip با دلیل مشخص و در گزارش فهرست شود.
4. دست نزن به: کامنت‌ها (comments controller/route/تست و GET /api/comment/)، npm audit و آپدیت dependencyها، AdminJS. مورد chatController (userId: req.user.companyId) رفتار عمدی است و باگ نیست؛ اگر در docs به‌عنوان باگ ثبت شده، به «رفتار عمدی» اصلاحش کن.
5. هیچ پکیج موجودی را آپدیت نکن. اگر devDependency جدید لازم شد، ترجیحاً npx بدون ذخیره، وگرنه در گزارش بنویس.
6. هیچ تماس شبکهٔ واقعی (AI، Google، ...). axios و صف را mock کن.
7. تست‌ها serial، idempotent، با fixtureهای QA/__qa_test__ و بدون باقی‌گذاشتن داده؛ cleanup در پایان هر suite.
8. تست را برای سبز شدن شل نکن.
9. محیط ویندوز است (d:\ratorai): به تفاوت ویندوز/لینوکس در مسیر فایل و سیگنال process توجه کن و محدودیت‌ها را بنویس.
10. الگو: node:test + node:assert/strict + supertest، helpers در tests/helpers (testApp.js، testFixtures.js، tier4Scenario.js).
11. بعد از هر بخش `npm run test:all` را اجرا کن و تا سبز نشده جلو نرو. در پایان `npm run test:coverage` بگیر.
12. مستندات: TEST_COVERAGE_MATRIX.md را با ردیف‌های جدید (فایل تست، Environment درست، وضعیت از legend) و LOCAL_TEST_AUDIT.md را با خلاصه و شمار تست/coverage به‌روز کن. ردیف npm audit را دست نزن. package.json فقط اسکریپت‌های جدید.
13. گزارش نهایی (فارسی، مختصر): فایل‌های جدید/تغییرکرده (تأیید کن هیچ فایل production تغییر نکرده)، نتیجهٔ واقعی تست‌ها با فهرست skipها، coverage قبل/بعد، جدول یافته‌ها (severity / مورد / endpoint یا فایل / پیشنهاد)، BLOCKED/PARTIAL و دلیل، ریسک‌ها.
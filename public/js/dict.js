/* All user-facing text, Urdu + English. Format: [key, English, اردو]. {vars} are substituted by t(). */
export const PART1 = [
/* ---- common ---- */
['brand', `Peer Bakhsh Welfare`, `پیر بخش ویلفیئر`],
['tagline', `Water · Cleanliness · Dignity`, `پانی · صفائی · وقار`],
['skip', `Skip to content`, `مواد پر جائیں`],
['back', `Back`, `واپس`], ['next', `Next`, `آگے`], ['submit', `Submit application`, `درخواست جمع کرائیں`],
['send', `Send`, `بھیجیں`], ['save', `Save`, `محفوظ کریں`], ['saved', `Saved`, `محفوظ ہو گیا`], ['sent', `Sent`, `بھیج دیا گیا`],
['close', `Close`, `بند کریں`], ['remove', `Remove`, `ہٹائیں`], ['copy', `Copy`, `کاپی`], ['copied', `Copied`, `کاپی ہو گیا`],
['yes', `Yes`, `ہاں`], ['no', `No`, `نہیں`], ['none', `Nothing to show yet.`, `ابھی کچھ موجود نہیں۔`],
['required', `Required`, `ضروری`], ['optional', `optional`, `اختیاری`], ['tbd', `To be announced`, `جلد اعلان ہوگا`],
['active', `Active`, `فعال`], ['disabled', `Disabled`, `غیر فعال`], ['enable', `Enable`, `فعال کریں`], ['disable', `Disable`, `غیر فعال کریں`],
['queued', `You are offline. Saved on this device — it will be sent automatically when you are back online.`, `انٹرنیٹ نہیں ہے۔ یہ اس ڈیوائس پر محفوظ ہو گیا ہے اور انٹرنیٹ آتے ہی خود بخود بھیج دیا جائے گا۔`],
['top.msg', `Clean water · Sanitation · A dignified community store`, `صاف پانی · صفائی · باوقار کمیونٹی اسٹور`],
['top.dignity', `Every family is treated with respect and privacy.`, `ہر خاندان کے ساتھ عزت اور رازداری کا برتاؤ۔`],
['nav.home', `Home`, `ہوم`], ['nav.about', `About`, `ہمارے بارے میں`], ['nav.programs', `Projects`, `ہمارے منصوبے`], ['nav.store', `Community Store`, `کمیونٹی اسٹور`],
['nav.status', `Check status`, `اپنی درخواست دیکھیں`], ['nav.transparency', `Transparency`, `شفافیت`], ['nav.contact', `Helpline`, `ہیلپ لائن`],
['nav.apply', `Apply`, `درخواست دیں`], ['nav.donate', `Donate`, `عطیہ دیں`], ['nav.volunteer', `Volunteer`, `رضاکار بنیں`], ['nav.news', `News & gallery`, `خبریں اور گیلری`],
['foot.about', `Peer Bakhsh Welfare runs RO water plants, wells, sanitation drives and a community store where verified families receive member prices — with privacy and dignity.`, `پیر بخش ویلفیئر RO پلانٹ، کنویں، صفائی مہمات اور ایک کمیونٹی اسٹور چلاتا ہے جہاں تصدیق شدہ خاندانوں کو عزت اور رازداری کے ساتھ رعایتی قیمت پر سامان ملتا ہے۔`],
['foot.links', `Quick links`, `اہم روابط`], ['foot.staff', `Staff portal`, `اسٹاف پورٹل`],

/* ---- offline / sync ---- */
['net.offline', `You are offline — your work is being saved on this device.`, `آپ آف لائن ہیں — آپ کا کام اس ڈیوائس پر محفوظ ہو رہا ہے۔`],
['net.pending', `Waiting to sync:`, `سنک ہونا باقی:`], ['net.sync', `Sync now`, `ابھی سنک کریں`],
['net.rejected', `{n} item(s) could not be accepted — dismiss`, `{n} اندراج قبول نہیں ہوئے — ہٹائیں`], ['net.dismissed', `Dismissed`, `ہٹا دیے گئے`],
['app.synced', `Your saved application was sent successfully.`, `آپ کی محفوظ شدہ درخواست کامیابی سے بھیج دی گئی۔`],
['vis.synced', `Saved field visit was synced.`, `محفوظ شدہ فیلڈ وزٹ سنک ہو گیا۔`],

/* ---- errors ---- */
['err.generic', `Something went wrong. Please try again.`, `کچھ غلط ہو گیا۔ براہِ کرم دوبارہ کوشش کریں۔`],
['err.offline', `You appear to be offline. Please check your internet connection.`, `آپ آف لائن لگتے ہیں۔ براہِ کرم انٹرنیٹ چیک کریں۔`],
['err.required', `Please fill this in.`, `براہِ کرم یہ پُر کریں۔`], ['err.fill', `Please fill in the required fields.`, `براہِ کرم ضروری خانے پُر کریں۔`],
['err.cnic', `CNIC must be 13 digits.`, `CNIC 13 ہندسوں کا ہونا چاہیے۔`], ['err.mobile', `Enter a valid mobile number, e.g. 0300 1234567.`, `درست موبائل نمبر لکھیں، مثلاً 0300 1234567۔`],
['err.number', `Enter a valid number.`, `درست عدد لکھیں۔`], ['err.under18', `Applicant must be 18 or older.`, `درخواست دہندہ کی عمر 18 سال یا زیادہ ہونی چاہیے۔`],
['err.otp', `That code is not correct or has expired.`, `کوڈ درست نہیں یا میعاد ختم ہو گئی۔`], ['err.gps', `Could not get your location. You can continue without it.`, `لوکیشن نہیں مل سکی۔ آپ اس کے بغیر بھی جاری رکھ سکتے ہیں۔`],
['err.file', `This file could not be read. Please use a photo (JPG/PNG) or PDF.`, `یہ فائل پڑھی نہیں جا سکی۔ تصویر (JPG/PNG) یا PDF استعمال کریں۔`],
['err.big', `File is too large (max 2.5 MB for PDF).`, `فائل بہت بڑی ہے (PDF زیادہ سے زیادہ 2.5 MB)۔`],
['err.fix', `Please fix the highlighted fields.`, `براہِ کرم نمایاں خانے درست کریں۔`], ['err.session', `Your verification expired. Please verify your mobile again.`, `تصدیق کی میعاد ختم ہو گئی۔ براہِ کرم موبائل دوبارہ تصدیق کریں۔`],
['e.forbidden', `You do not have permission to do this.`, `آپ کو اس کام کی اجازت نہیں۔`], ['e.locked', `Too many attempts. Try again in 15 minutes.`, `بہت زیادہ کوششیں۔ 15 منٹ بعد دوبارہ کریں۔`],
['e.verification_required', `Verification (a verified call or visit) is required before approval. To proceed anyway, write an override reason.`, `منظوری سے پہلے تصدیق (کال یا وزٹ) ضروری ہے۔ پھر بھی آگے بڑھنے کے لیے استثنا کی وجہ لکھیں۔`],
['e.same_approver', `A second, different approver must give the final approval.`, `حتمی منظوری کوئی دوسرا منظور کنندہ دے گا۔`],
['e.reason_required', `Please write a clear reason (and category for rejection).`, `براہِ کرم واضح وجہ لکھیں (رد کرنے پر قسم بھی چنیں)۔`],
['e.already_final', `This application already has a final decision.`, `اس درخواست کا حتمی فیصلہ ہو چکا ہے۔`], ['e.exists', `That username already exists.`, `یہ یوزر نیم پہلے سے موجود ہے۔`],
['e.validation', `Some fields are not valid.`, `کچھ خانے درست نہیں۔`], ['e.bad_code', `Incorrect code.`, `غلط کوڈ۔`], ['e.rate_limited', `Too many codes requested. Please wait a few minutes.`, `بہت زیادہ کوڈ منگوائے گئے۔ چند منٹ انتظار کریں۔`],
['e.duplicate_cnic', `An application with this CNIC already exists.`, `اس CNIC پر درخواست پہلے سے موجود ہے۔`], ['e.not_found', `Not found.`, `نہیں ملا۔`], ['e.self', `You cannot do this to your own account.`, `آپ اپنے اکاؤنٹ کے ساتھ یہ نہیں کر سکتے۔`],
['e.bad_user', `Invalid selection.`, `غلط انتخاب۔`], ['e.too_large', `Upload is too large.`, `اپ لوڈ بہت بڑا ہے۔`], ['e.unauthorized', `Please sign in again.`, `براہِ کرم دوبارہ لاگ اِن کریں۔`],

/* ---- home ---- */
['home.eyebrow', `Community welfare`, `فلاحِ عامہ`],
['home.h1', `Clean water. Clean streets. <em>Dignified</em> help.`, `صاف پانی۔ صاف گلیاں۔ <em>عزت</em> کے ساتھ مدد۔`],
['home.lead', `We run RO water plants, wells and sanitation drives, and a community store where verified families receive member prices. Apply from your phone — no queues, no paperwork.`, `ہم RO پلانٹ، کنویں اور صفائی مہمات چلاتے ہیں، اور ایک کمیونٹی اسٹور جہاں تصدیق شدہ خاندانوں کو رعایتی قیمت پر سامان ملتا ہے۔ اپنے موبائل سے درخواست دیں — نہ قطار، نہ کاغذی کارروائی۔`],
['home.drop', `Every family treated with respect, every decision made by people.`, `ہر خاندان کے ساتھ عزت، اور ہر فیصلہ انسانوں کے ہاتھ میں۔`],
['c.families', `Families supported`, `مستفید خاندان`], ['c.water', `Litres of clean water`, `صاف پانی (لیٹر)`], ['c.sanitation', `Sanitation drives`, `صفائی مہمات`], ['c.wells', `Wells & hand pumps serving`, `فعال کنویں / ہینڈ پمپ`],
['proj.eyebrow', `What we do`, `ہمارا کام`], ['proj.title', `Four ways we serve the community`, `چار طریقوں سے خدمتِ خلق`], ['proj.lead', `Each project is tracked, maintained and reported — so you can see where help goes.`, `ہر منصوبے کا ریکارڈ، دیکھ بھال اور رپورٹ رکھی جاتی ہے تاکہ آپ دیکھ سکیں کہ مدد کہاں پہنچ رہی ہے۔`],
['p.ro', `RO water plants`, `RO واٹر پلانٹ`], ['p.ro.d', `Safe, filtered drinking water for the neighbourhood.`, `محلے کے لیے محفوظ، فلٹر شدہ پینے کا پانی۔`],
['p.ro.long', `Filtered drinking water available to everyone nearby, with regular filter changes and water-quality (TDS) checks.`, `قریبی سب لوگوں کے لیے فلٹر شدہ پینے کا پانی، باقاعدہ فلٹر تبدیلی اور پانی کے معیار (TDS) کی جانچ کے ساتھ۔`],
['p.ro.b1', `Daily litres and families served are recorded`, `روزانہ دیے گئے لیٹر اور مستفید افراد کا ریکارڈ`], ['p.ro.b2', `Filters and membranes replaced on schedule`, `فلٹر اور membrane وقت پر تبدیل`], ['p.ro.b3', `Report a fault and a technician is assigned`, `خرابی بتائیں، ٹیکنیشن مقرر ہوگا`],
['p.wells', `Wells & hand pumps`, `کنویں اور ہینڈ پمپ`], ['p.wells.d', `Reliable water points, repaired and tested.`, `قابلِ اعتماد پانی کے مقامات، مرمت اور جانچ کے ساتھ۔`],
['p.wells.long', `Wells and hand pumps installed and maintained for families without safe water at home.`, `ان خاندانوں کے لیے کنویں اور ہینڈ پمپ جن کے گھر میں محفوظ پانی نہیں۔`],
['p.wells.b1', `Depth, condition and repair history kept`, `گہرائی، حالت اور مرمت کی تاریخ محفوظ`], ['p.wells.b2', `Periodic water testing`, `پانی کی باقاعدہ جانچ`], ['p.wells.b3', `Broken pumps can be reported to us`, `خراب پمپ کی اطلاع دی جا سکتی ہے`],
['p.safai', `Sanitation drives`, `صفائی مہمات`], ['p.safai.d', `Scheduled clean-ups, with before/after records.`, `طے شدہ صفائی مہمات، پہلے اور بعد کی تصاویر کے ساتھ۔`],
['p.safai.long', `Organised street clean-ups carried out by teams and volunteers, planned by area and date.`, `ٹیموں اور رضاکاروں کی منظم گلی صفائی، علاقے اور تاریخ کے مطابق۔`],
['p.safai.b1', `Schedule by area, team and tools`, `علاقہ، ٹیم اور اوزار کے مطابق شیڈول`], ['p.safai.b2', `Before / after photos`, `پہلے / بعد کی تصاویر`], ['p.safai.b3', `Tell us about a dirty street`, `گندی گلی کی اطلاع دیں`],
['p.store', `Community store`, `کمیونٹی اسٹور`], ['p.store.d', `Everyday goods at member prices for verified families.`, `تصدیق شدہ خاندانوں کے لیے روزمرہ سامان رعایتی قیمت پر۔`],
['p.store.long', `A departmental store open to all. Verified member families receive a discount on every purchase, privately, using a digital card.`, `سب کے لیے کھلا ڈیپارٹمنٹل اسٹور۔ تصدیق شدہ ممبر خاندانوں کو ڈیجیٹل کارڈ کے ذریعے، رازداری کے ساتھ ہر خریداری پر رعایت ملتی ہے۔`],
['p.store.b1', `Ordinary shop for everyone`, `سب کے لیے عام دکان`], ['p.store.b2', `Member price shown quietly at the counter`, `کاؤنٹر پر رعایتی قیمت خاموشی سے لگتی ہے`], ['p.store.b3', `Monthly limits scale with family size`, `ماہانہ حد خاندان کے افراد کے مطابق`],
['p.report', `Report an issue`, `مسئلے کی اطلاع دیں`], ['store.more', `Store details`, `اسٹور کی تفصیل`],
['how.eyebrow', `How it works`, `طریقہ کار`], ['how.title', `From application to card in four steps`, `درخواست سے کارڈ تک چار مراحل`], ['how.lead', `Software helps us sort and check applications quickly. People make every final decision.`, `سافٹ ویئر درخواستوں کی ترتیب اور جانچ تیز کرتا ہے۔ ہر حتمی فیصلہ انسان کرتے ہیں۔`],
['how.1', `Apply`, `درخواست دیں`], ['how.1d', `Verify your mobile and fill the form on your phone, or ask our staff to fill it with you.`, `موبائل تصدیق کر کے فارم بھریں، یا ہمارے عملے سے مدد لیں۔`],
['how.2', `We check`, `ہم جانچتے ہیں`], ['how.2d', `Documents are checked and we may call you or your references.`, `دستاویزات کی جانچ ہوتی ہے اور ہم آپ یا آپ کے حوالوں کو کال کر سکتے ہیں۔`],
['how.3', `A visit, if needed`, `ضرورت ہو تو وزٹ`], ['how.3d', `A respectful home visit by a trained verifier.`, `تربیت یافتہ ویریفائر کا باادب گھریلو وزٹ۔`],
['how.4', `Committee decides`, `کمیٹی فیصلہ کرتی ہے`], ['how.4d', `You get an SMS/WhatsApp message, then your digital card at the store.`, `آپ کو SMS / واٹس ایپ پیغام ملتا ہے، پھر اسٹور پر ڈیجیٹل کارڈ۔`],
['dig.eyebrow', `Our promise`, `ہمارا وعدہ`], ['dig.quote', `No lists on display. No one is singled out at the counter. Your information is used only to help you.`, `کوئی فہرست آویزاں نہیں۔ کاؤنٹر پر کسی کو الگ نہیں کیا جاتا۔ آپ کی معلومات صرف آپ کی مدد کے لیے استعمال ہوتی ہیں۔`],
['dig.1', `Private by design`, `رازداری بنیادی اصول`], ['dig.1d', `Beneficiary names are never published. Public reports show totals only.`, `مستفید افراد کے نام کبھی شائع نہیں ہوتے۔ عوامی رپورٹوں میں صرف مجموعی اعداد ہوتے ہیں۔`],
['dig.2', `Open about decisions`, `فیصلوں میں شفافیت`], ['dig.2d', `Every approval or rejection is recorded with who decided, when and why.`, `ہر منظوری یا رد کا ریکارڈ ہوتا ہے: کس نے، کب اور کیوں۔`],
['dig.3', `People, not machines`, `انسان، مشین نہیں`], ['dig.3d', `Automatic scoring is only advice for the committee — it never decides by itself.`, `خودکار اسکور صرف کمیٹی کے لیے مشورہ ہے — وہ خود فیصلہ نہیں کرتا۔`],

/* ---- about ---- */
['about.title', `About us`, `ہمارے بارے میں`], ['about.lead', `A neighbourhood welfare organisation serving families with water, cleanliness and fair prices.`, `ایک محلہ جاتی فلاحی ادارہ جو پانی، صفائی اور مناسب قیمت کے ذریعے خاندانوں کی خدمت کرتا ہے۔`],
['about.mission', `Our mission`, `ہمارا مقصد`], ['about.mission.p', `To make safe water, clean surroundings and everyday essentials reachable for every family in our area — and to do it in a way that protects their dignity.`, `اپنے علاقے کے ہر خاندان تک محفوظ پانی، صاف ماحول اور روزمرہ ضروریات پہنچانا — اور یہ کام ان کی عزتِ نفس کی حفاظت کے ساتھ کرنا۔`],
['about.gov', `How we make decisions`, `ہم فیصلے کیسے کرتے ہیں`], ['about.gov.p', `Technology speeds up our work and reduces mistakes, but whether a family is eligible is always decided by authorised people.`, `ٹیکنالوجی ہمارا کام تیز اور غلطیاں کم کرتی ہے، مگر کوئی خاندان مستحق ہے یا نہیں، اس کا فیصلہ ہمیشہ مجاز افراد کرتے ہیں۔`],
['about.g1', `Final eligibility decisions are made by the committee or admin only.`, `اہلیت کا حتمی فیصلہ صرف کمیٹی یا ایڈمن کرتا ہے۔`], ['about.g2', `Every decision records who, when and why.`, `ہر فیصلے میں کس نے، کب اور کیوں درج ہوتا ہے۔`],
['about.g3', `Applications are verified by call and, where needed, a visit.`, `درخواستوں کی تصدیق کال اور ضرورت پر وزٹ سے ہوتی ہے۔`], ['about.g4', `Eligibility is re-checked every 6–12 months.`, `ہر 6 سے 12 ماہ بعد اہلیت کی دوبارہ جانچ ہوتی ہے۔`],
['about.team', `Team & registration`, `ٹیم اور رجسٹریشن`], ['about.team.p', `Our team, legal registration and contact details will be published here.`, `ہماری ٹیم، قانونی رجسٹریشن اور رابطے کی تفصیل یہاں شائع کی جائے گی۔`],

/* ---- store ---- */
['store.title', `Community store`, `کمیونٹی اسٹور`], ['store.lead', `A neighbourhood departmental store. Everyone can shop; verified families receive member prices.`, `محلے کا ڈیپارٹمنٹل اسٹور۔ ہر کوئی خریداری کر سکتا ہے؛ تصدیق شدہ خاندانوں کو ممبر قیمت ملتی ہے۔`],
['store.how', `How member prices work`, `ممبر قیمت کیسے کام کرتی ہے`], ['store.h1', `Apply online or with our staff. Once approved you receive a digital card.`, `آن لائن یا ہمارے عملے کے ساتھ درخواست دیں۔ منظوری کے بعد آپ کو ڈیجیٹل کارڈ ملتا ہے۔`],
['store.h2', `At the counter the cashier scans your card; the discount is applied automatically.`, `کاؤنٹر پر کیشیئر آپ کا کارڈ اسکین کرتا ہے؛ رعایت خود بخود لگ جاتی ہے۔`], ['store.h3', `Monthly limits depend on the size of your family.`, `ماہانہ حد آپ کے خاندان کے افراد کی تعداد کے مطابق ہوتی ہے۔`],
['store.privacy', `Your receipt looks like everyone else's. No lists, no announcements, no one is identified at the store.`, `آپ کی رسید سب کی طرح ہوتی ہے۔ کوئی فہرست یا اعلان نہیں، اسٹور پر کسی کی شناخت ظاہر نہیں ہوتی۔`],
['store.visit', `Visit us`, `تشریف لائیں`], ['store.addr', `Address`, `پتہ`], ['store.hours', `Hours`, `اوقات`], ['store.disc', `Member discount`, `ممبر رعایت`], ['store.nomap', `Map will appear once the store location is set.`, `اسٹور کا مقام درج ہونے پر نقشہ نظر آئے گا۔`],

/* ---- donate ---- */
['don.title', `Donate`, `عطیہ دیں`], ['don.lead', `Your gift keeps water running, streets clean and the store affordable.`, `آپ کا عطیہ پانی جاری رکھتا، گلیاں صاف رکھتا اور اسٹور کو سستا رکھتا ہے۔`],
['don.funds', `Choose where your gift goes`, `عطیہ کہاں لگے، منتخب کریں`], ['fund.zakat', `Zakat`, `زکوٰۃ`], ['fund.zakatd', `Kept in a separate fund and spent only on eligible recipients.`, `الگ فنڈ میں رکھی جاتی ہے اور صرف مستحقین پر خرچ ہوتی ہے۔`],
['fund.sadaqah', `Sadaqah`, `صدقہ`], ['fund.sadaqahd', `Voluntary giving for any of our projects.`, `ہمارے کسی بھی منصوبے کے لیے نفلی عطیہ۔`], ['fund.fitrana', `Fitrana`, `فطرانہ`], ['fund.fitranad', `Kept separately and distributed as required.`, `الگ رکھا جاتا اور شرعی تقاضے کے مطابق تقسیم ہوتا ہے۔`],
['fund.general', `General / project`, `عام / منصوبہ`], ['fund.generald', `For wherever the need is greatest, or a project you choose.`, `جہاں سب سے زیادہ ضرورت ہو، یا آپ کا منتخب کردہ منصوبہ۔`],
];

import { PART2 } from './dict2.js';
import { PART3 } from './dict3.js';
import { PART4 } from './dict4.js';
import { PART5 } from './dict5.js';
export const DICT = {};
for (const [k, en, ur] of [...PART1, ...PART2, ...PART3, ...PART4, ...PART5]) DICT[k] = { en, ur };

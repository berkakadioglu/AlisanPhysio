import { BRAND } from "@/lib/brand";
import type { Lang } from "@/lib/i18n";

export type Localized<T> = Readonly<Record<Lang, T>>;

export function marketingText<
  const T extends Readonly<Record<Lang, unknown>>,
  L extends Lang,
>(lang: L, value: T): T[L] {
  return value[lang];
}

export function marketingTemplate(
  template: string,
  values: Record<string, string | number>,
): string {
  return Object.entries(values).reduce(
    (result, [key, value]) =>
      result.replace(new RegExp(`\\{${key}\\}`, "g"), String(value)),
    template,
  );
}

export { pageTitle } from "@/lib/brand";

/** "CAD 120": prices are written with the currency code, never a symbol. */
export function priceLabel(price: { amount: number; currency: string }): string {
  return `${price.currency} ${price.amount}`;
}

/**
 * The plan section's "See a sample program" link: the public sample's private
 * link (/p/<token>), or null while no sample is chosen (no link renders).
 */
export function sampleProgramHref(token: string): string | null {
  const clean = token.trim();
  return clean === "" ? null : `/p/${encodeURIComponent(clean)}`;
}

/** Whether a localized value has text in both languages. */
export function hasText(value: Localized<string>): boolean {
  return value.en.trim() !== "" && value.tr.trim() !== "";
}

/**
 * The questions the home page shows: not pending, and answered in both
 * languages (an answer Alişan has not written yet never renders as a blank).
 */
export function visibleFaqItems<T extends { answer: Localized<string>; pending: boolean }>(
  items: readonly T[],
): T[] {
  return items.filter((item) => !item.pending && hasText(item.answer));
}

/**
 * Single source of truth for the public marketing experience.
 *
 * All biography, credentials, statistics, pricing and asset paths
 * live here so the marketing components remain structural and copy-free.
 * Public copy rules: no em dashes (en dashes only in number ranges), and
 * Turkish speaks to the visitor as "sen".
 */
export const MARKETING = {
  brand: BRAND,
  locale: {
    en: "en-CA",
    tr: "tr-TR",
  },
  metadata: {
    // The home page title is exactly the brand.
    homeTitle: { en: BRAND.name, tr: BRAND.name },
    homeDescription: {
      en: "Online coaching from a physiotherapist and personal trainer. A personal plan on your phone, updated every month. Start with a free 30-minute call.",
      tr: "Fizyoterapist ve kişisel antrenörden online koçluk. Telefonunda sana özel, her ay yenilenen bir plan. Ücretsiz 30 dakikalık görüşmeyle başla.",
    },
  },
  nav: {
    primaryLabel: { en: "Primary navigation", tr: "Ana navigasyon" },
    skipLabel: { en: "Skip to main content", tr: "Ana içeriğe geç" },
    languageLabel: { en: "Choose language", tr: "Dil seç" },
    menuLabel: { en: "Open navigation menu", tr: "Navigasyon menüsünü aç" },
    closeMenuLabel: { en: "Close navigation menu", tr: "Navigasyon menüsünü kapat" },
    // In the phone's menu, where the header has only an icon.
    themeText: { en: "Light or dark", tr: "Açık veya koyu" },
    // `label` in the header, `title` and `line` in the phone's menu; {price} is the pricing config's ("CAD 120").
    links: [
      {
        href: "/#month",
        label: { en: "Your month", tr: "Bir ayın" },
        title: { en: "Your month with Alişan", tr: "Alişan'la bir ayın" },
        line: { en: "How it works, in three steps", tr: "Üç adımda nasıl işliyor" },
      },
      {
        href: "/#coach",
        label: { en: "Your coach", tr: "Koçun" },
        title: { en: "Your coach", tr: "Koçun" },
        line: { en: "Who writes your program", tr: "Programını kim yazıyor" },
      },
      {
        href: "/#plans",
        label: { en: "Plan", tr: "Plan" },
        title: { en: "Plan and price", tr: "Plan ve fiyat" },
        line: { en: "{price} a month, first call free", tr: "Aylık {price}, ilk görüşme ücretsiz" },
      },
      {
        href: "/#faq",
        label: { en: "Questions", tr: "Sorular" },
        title: { en: "Questions", tr: "Sorular" },
        line: { en: "Gym, injuries, time zones", tr: "Salon, sakatlık, saat farkı" },
      },
    ],
    book: { href: "/#book", label: { en: "Book a call", tr: "Görüşme al" } },
    portal: {
      // The header of /demo.
      anonymous: { en: "Log in", tr: "Giriş" },
      // The khaki pill: signed out it opens the sign-in panel.
      client: { en: "My program", tr: "Programım" },
      staff: { en: "Admin", tr: "Yönetim" },
    },
    // The card on top of the phone's menu.
    menuCard: {
      question: { en: "Already training with Alişan?", tr: "Alişan'la çalışıyor musun?" },
      open: { en: "Open my program", tr: "Programımı aç" },
      staff: { en: "You're signed in", tr: "Giriş yaptın" },
      openStaff: { en: "Open the admin area", tr: "Yönetimi aç" },
    },
    whatsApp: { en: "Write to Alişan", tr: "Alişan'a yaz" },
    signIn: {
      title: { en: "Open your program", tr: "Programını aç" },
      text: {
        en: "Your username and password are in Alişan's WhatsApp message.",
        tr: "Kullanıcı adın ve şifren Alişan'ın WhatsApp mesajında.",
      },
      notYet: { en: "Not a client yet?", tr: "Henüz danışan değil misin?" },
      book: { en: "Book a free call", tr: "Ücretsiz görüşme al" },
    },
    // Under the button of the bar at the foot of the phone.
    callBarNote: { en: "then {price} a month, if you continue", tr: "devam edersen aylık {price}" },
  },
  // A signed-in client on the public site sees their program first (lib/site-program.ts).
  program: {
    hi: { en: "Hi {name}, your {month} program is ready", tr: "Selam {name}, {month} programın hazır" },
    ready: { en: "Your {month} program is ready", tr: "{month} programın hazır" },
    yours: { en: "Your {month} program", tr: "{month} programın" },
    days: { en: "{n} days", tr: "{n} gün" },
    day: { en: "{n} day", tr: "{n} gün" },
    last: { en: "last trained on {day}", tr: "son antrenman {day}" },
    lastYesterday: { en: "last trained yesterday", tr: "son antrenman dün" },
    lastToday: { en: "trained today", tr: "bugün çalıştın" },
    half: { en: "{day}, {n} of {total} done", tr: "{day}, {n}/{total} tamam" },
    started: { en: "Started {n} min ago", tr: "{n} dakika önce başladın" },
    startedHours: { en: "Started {n} h ago", tr: "{n} saat önce başladın" },
    startedNow: { en: "Started just now", tr: "Az önce başladın" },
    open: { en: "Open", tr: "Aç" },
    carryOn: { en: "Carry on", tr: "Devam et" },
    openMonth: { en: "Open my {month} program", tr: "{month} programımı aç" },
    // Alişan writes the day's name himself: no Turkish ending can be put on it.
    carryOnWith: { en: "Carry on with {day}", tr: "Devam et: {day}" },
    // Nothing is written for them yet.
    none: { en: "Open my program", tr: "Programımı aç" },
    noneTitle: { en: "Your program", tr: "Programın" },
  },
  hero: {
    // YouTube id (unlisted) of the full intro video: it takes the panel next to
    // Alişan's name (#coach) and plays there, with sound. Without it: his portrait
    // (coach.portrait), and without that the mark.
    videoId: "",
    // Optional 6–8 s muted loop before the tap, in /public/media (mp4/webm, ≤ 2 MB), e.g. "/media/intro-loop.mp4".
    previewLoop: "",
    poster: "/media/introduction-film-poster.svg",
    caption: { en: "Meet Alişan", tr: "Alişan'la tanış" },
    playLabel: { en: "Play the intro video, with sound", tr: "Tanıtım videosunu sesli oynat" },
    videoTitle: { en: "Meet Alişan: the intro video", tr: "Alişan'la tanış: tanıtım videosu" },
    // Two sentences, each on its own line.
    headline: {
      en: ["Get stronger.", "Coached by a physiotherapist."],
      tr: ["Daha güçlü ol.", "Fizyoterapist koçluğunda."],
    },
    lead: {
      en: "Alişan writes your program every month. You open it on your phone and train.",
      tr: "Alişan her ay senin programını yazıyor. Sen telefonundan açıp çalışıyorsun.",
    },
    // Two facts side by side; the amount of the second is the pricing config's ("CAD 120").
    free: { en: "Free", tr: "Ücretsiz" },
    freeNote: { en: "your first call", tr: "ilk görüşmen" },
    priceNote: { en: "a month, if you continue", tr: "aylık, devam edersen" },
    primaryCta: { en: "Book a free 30-min call", tr: "Ücretsiz 30 dk görüşme al" },
    // Under the hero, after his name.
    strip: {
      en: "BSc Physiotherapy & Rehabilitation, personal trainer, 50+\u00a0clients coached",
      tr: "Fizyoterapi ve Rehabilitasyon Lisansı, kişisel antrenör, 50+\u00a0danışan",
    },
  },
  // The phone in the hero (components/home/phone.tsx, steps in lib/home-phone.ts).
  phone: {
    label: { en: "Try the app: a sample workout", tr: "Uygulamayı dene: örnek bir antrenman" },
    hint: { en: "This is the app. Do a set.", tr: "Uygulama bu. Bir set yap." },
    // Replaces the hint once an exercise is finished.
    yours: {
      en: "Yours is written for you. It starts with a free call.",
      tr: "Seninki sana özel yazılır. Ücretsiz bir görüşmeyle başlar.",
    },
    day: { en: "Lower body", tr: "Alt vücut" },
    set: { en: "Set {n}", tr: "Set {n}" },
    sets: { en: "sets", tr: "set" },
    reps: { en: "reps", tr: "tekrar" },
    next: { en: "Next exercise", tr: "Sıradaki hareket" },
    again: { en: "That was a workout. Again?", tr: "Bir antrenman bitti. Tekrar?" },
    // Read out with the small picture of a finished exercise.
    finished: { en: "done", tr: "bitti" },
    exercises: {
      squat: {
        name: { en: "Back squat", tr: "Back squat" },
        reps: 8,
        cue: { en: "Keep your heels down and your chest up.", tr: "Topuklar yerde, göğüs yukarıda kalsın." },
      },
      hinge: {
        name: { en: "Romanian deadlift", tr: "Romanian deadlift" },
        reps: 10,
        cue: { en: "Push your hips back, keep the bar close.", tr: "Kalçanı geriye it, barı yakın tut." },
      },
      lunge: {
        name: { en: "Split squat", tr: "Split squat" },
        reps: 10,
        cue: { en: "Go straight down, front heel on the floor.", tr: "Dümdüz aşağı in, ön topuk yerde." },
      },
      press: {
        name: { en: "Overhead press", tr: "Overhead press" },
        reps: 8,
        cue: { en: "Ribs down, bar over the middle of your foot.", tr: "Kaburgalar aşağıda, bar ayak ortasının üstünde." },
      },
    },
  },
  // "Your month with Alişan": three cards.
  month: {
    title: { en: "Your month with Alişan", tr: "Alişan'la bir ayın" },
    // The picture, its title and the month are the real link preview's (lib/home-month.ts).
    link: {
      title: { en: "A link on WhatsApp", tr: "WhatsApp'tan bir link" },
      text: {
        en: "Sign in once. After that your program opens with one tap.",
        tr: "Bir kez giriş yaparsın, sonra programın tek dokunuşla açılır.",
      },
      message: { en: "Hi, here is your new link:", tr: "Selam, yeni linkin burada:" },
      exampleName: { en: "your-name", tr: "adin-soyadin" },
    },
    days: {
      title: { en: "Pick the day and train", tr: "Günü seç, çalış" },
      text: {
        en: "Every exercise has its video, sets, reps and Alişan's notes.",
        tr: "Her harekette video, set, tekrar ve Alişan'ın notu var.",
      },
      count: { en: "{n} exercises", tr: "{n} hareket" },
      // `move` and `at` pick the drawing (lib/figure.ts).
      list: [
        { name: { en: "Lower body", tr: "Alt vücut" }, exercises: 4, move: "hinge", at: 0.75 },
        { name: { en: "Upper body", tr: "Üst vücut" }, exercises: 4, move: "press", at: 0.35 },
        { name: { en: "Daily physiotherapy", tr: "Günlük fizyoterapi" }, exercises: 3, move: "march", at: 1 },
      ],
    },
    // The three levels are the app's own words (pain.little, pain.lot, pain.stopped in lib/i18n.ts).
    pain: {
      title: { en: "Something hurts? Tell him", tr: "Ağrı mı var? Söyle" },
      text: {
        en: "Tap how much. Alişan sees it and can change the exercise.",
        tr: "Ne kadar ağrıdığını seç. Alişan görür, hareketi değiştirebilir.",
      },
      question: { en: "Does the back squat hurt?", tr: "Back squat'ta ağrı var mı?" },
      from: { en: "Alişan", tr: "Alişan" },
      answers: {
        little: {
          text: { en: "Go lighter today and stop at a comfortable depth.", tr: "Bugün hafif git, rahat ettiğin yerde dur." },
          move: "squat",
          name: { en: "Back squat", tr: "Back squat" },
          note: { en: "Back squat, lighter", tr: "Back squat, daha hafif" },
        },
        lot: {
          text: { en: "I changed the squat. Do this one instead.", tr: "Squat'ı değiştirdim. Yerine bunu yap." },
          move: "sit",
          name: { en: "Sit to stand", tr: "Otur kalk" },
          note: { en: "Instead of back squat", tr: "Back squat yerine" },
        },
        stopped: {
          text: { en: "Leave it for today. I changed it for next time.", tr: "Bugün bırak. Bir dahakine değiştirdim." },
          move: "sit",
          name: { en: "Sit to stand", tr: "Otur kalk" },
          note: { en: "Instead of back squat", tr: "Back squat yerine" },
        },
      },
    },
  },
  coach: {
    // A real photo, 4:5 (e.g. "/media/alisan-portrait.jpg").
    portrait: "",
    portraitAlt: {
      en: "Alişan Alpdoğan, physiotherapist and personal trainer",
      tr: "Fizyoterapist ve kişisel antrenör Alişan Alpdoğan",
    },
    role: { en: "Physiotherapist and personal trainer", tr: "Fizyoterapist ve kişisel antrenör" },
    bio: {
      en: "Alişan studied physiotherapy in Istanbul and fitness in Toronto, and has coached clients in both countries, in Turkish and English. He writes every program for one person.",
      tr: "Alişan İstanbul'da fizyoterapi, Toronto'da fitness okudu. İki ülkede de, Türkçe ve İngilizce danışanlarla çalıştı. Her programı tek bir kişi için yazıyor.",
    },
    // One or two sentences in Alişan's own words. Renders only when set.
    approach: { en: "", tr: "" },
    moreLabel: { en: "Full CV", tr: "Tüm özgeçmiş" },
    timelineLabel: { en: "Experience and education", tr: "Deneyim ve eğitim" },
    timeline: [
      {
        years: "2024–2026",
        title: { en: "Personal trainer, Vive Fitness and Pure Fitness", tr: "Kişisel antrenör, Vive Fitness ve Pure Fitness" },
        place: { en: "Toronto", tr: "Toronto" },
      },
      {
        years: "2024–2025",
        title: { en: "Fitness & Health Promotion, Seneca", tr: "Fitness & Health Promotion, Seneca" },
        place: { en: "Toronto", tr: "Toronto" },
      },
      {
        years: "2022–2023",
        title: { en: "Founder, Alenex Therapy", tr: "Kurucu, Alenex Therapy" },
        place: { en: "Türkiye", tr: "Türkiye" },
      },
      {
        years: "2017–2021",
        title: {
          en: "BSc Physiotherapy & Rehabilitation, İstinye University",
          tr: "Fizyoterapi ve Rehabilitasyon Lisansı, İstinye Üniversitesi",
        },
        place: { en: "Istanbul", tr: "İstanbul" },
      },
    ],
    certificationsLabel: { en: "Certifications", tr: "Sertifikalar" },
    // The line under the name is left out when empty.
    certifications: [
      {
        name: { en: "Corrective Exercise Specialist", tr: "Düzeltici Egzersiz Uzmanı" },
        line: { en: "Fitness Movement Institute", tr: "Fitness Movement Institute" },
      },
      {
        name: { en: "Medical Exercise Trainer", tr: "Medikal Egzersiz Eğitmeni" },
        line: { en: "Fitness Movement Institute", tr: "Fitness Movement Institute" },
      },
      {
        name: { en: "Pilates Instructor", tr: "Pilates Eğitmeni" },
        // Issued by Urban Health Pilates Academy.
        line: { en: "Reformer, Cadillac, Mat, Chair", tr: "Reformer, Cadillac, Mat, Chair" },
      },
      {
        name: { en: "Standard First Aid & CPR/AED", tr: "Standart İlk Yardım ve CPR/AED" },
        line: { en: "", tr: "" },
      },
    ],
  },
  plans: {
    title: { en: "One plan. Your first call is free.", tr: "Tek plan. İlk görüşmen ücretsiz." },
    // Under the big price; the price itself is read from the pricing config ("CAD 120").
    priceNote: { en: "per month, everything below included", tr: "aylık, aşağıdakilerin hepsi dahil" },
    included: [
      {
        title: { en: "Personalized program", tr: "Sana özel program" },
        line: { en: "Built for you, updated every month.", tr: "Sana göre hazırlanır, her ay yenilenir." },
      },
      {
        title: { en: "A video for every exercise", tr: "Her harekete video" },
        line: { en: "Watch it in the app while you train.", tr: "Antrenman sırasında uygulamada izle." },
      },
      {
        title: { en: "Nutrition guidance", tr: "Beslenme rehberi" },
        line: { en: "Meals with amounts, if you want it.", tr: "İstersen, miktarlarıyla öğünler." },
      },
      {
        title: { en: "Weekday messages", tr: "Hafta içi mesaj" },
        line: { en: "Replies within 24 hours.", tr: "24 saat içinde cevap." },
      },
      {
        title: { en: "Monthly review", tr: "Aylık değerlendirme" },
        line: { en: "What worked, what to change.", tr: "Ne işe yaradı, ne değişecek." },
      },
    ],
    // Under the rows, only while PUBLIC_SAMPLE_TOKEN (brand.ts) is set (sampleProgramHref).
    sampleLink: { en: "See a sample program", tr: "Örnek bir programa bak" },
    // The last line of the booking card.
    afterNote: {
      en: "If it feels right, Alişan sets up your account and your first month's plan.",
      tr: "Uygun görürsen Alişan hesabını ve ilk ayın planını hazırlar.",
    },
  },
  faq: {
    title: { en: "Straight answers.", tr: "Net cevaplar." },
    // `pending`: the answer still has to come from Alişan; pending items (and
    // any item without answers in both languages) do not render.
    items: [
      {
        question: { en: "Is it fully online?", tr: "Tamamen online mı?" },
        answer: {
          en: "Yes. Your plan, videos and check-ins live in the app, and you message Alişan directly.",
          tr: "Evet. Planın, videoların ve kontrollerin uygulamada; Alişan'a doğrudan yazıyorsun.",
        },
        pending: false,
      },
      {
        question: { en: "Do I need a gym?", tr: "Spor salonu şart mı?" },
        answer: {
          en: "No. Your plan is built around the equipment you can actually use.",
          tr: "Hayır. Plan, gerçekten kullanabildiğin ekipmana göre hazırlanır.",
        },
        pending: false,
      },
      {
        question: { en: "Can it work around an old injury or pain?", tr: "Eski bir sakatlık ya da ağrıyla olur mu?" },
        answer: {
          en: "Yes. Your history is part of the plan from day one. Online coaching does not replace an in-person medical assessment when one is needed.",
          tr: "Olur. Geçmişin ilk günden planın parçası. Gerektiğinde online koçluk yüz yüze tıbbi değerlendirmenin yerini tutmaz.",
        },
        pending: false,
      },
      {
        question: { en: "What happens after the call?", tr: "Görüşmeden sonra ne oluyor?" },
        answer: {
          en: "If it feels right, Alişan sets up your account and your first month's plan. He replies on weekdays within 24 hours.",
          tr: "Uygun görürsen Alişan hesabını ve ilk ayın planını hazırlar. Hafta içi 24 saat içinde dönüş yapar.",
        },
        pending: false,
      },
      {
        question: { en: "How do I pay?", tr: "Nasıl ödeme yaparım?" },
        answer: { en: "", tr: "" },
        pending: true,
      },
      {
        question: { en: "Can I cancel?", tr: "İptal edebilir miyim?" },
        answer: { en: "", tr: "" },
        pending: true,
      },
    ],
  },
  closing: {
    title: { en: "Your first call is free.", tr: "İlk görüşmen ücretsiz." },
  },
  demo: {
    metadata: {
      title: {
        en: "Demo | Train with Alisan",
        tr: "Demo | Train with Alisan",
      },
      description: {
        en: "Explore a public, read-only walkthrough of the Train with Alisan client dashboard using sample data.",
        tr: "Train with Alisan danışan panelini örnek verilerle, herkese açık ve salt okunur bir demoda inceleyin.",
      },
    },
    intro: {
      eyebrow: { en: "A look inside", tr: "İçeriden bir bakış" },
      title: {
        en: "Your whole coaching plan, in one calm place.",
        tr: "Tüm koçluk planınız, sade ve tek bir yerde.",
      },
      body: {
        en: "Explore a realistic sample client panel. Switch views, browse programme months and open exercise guidance. Nothing here is connected to a real account.",
        tr: "Gerçekçi bir örnek danışan panelini inceleyin. Görünümler arasında geçin, program aylarına göz atın ve egzersiz yönlendirmelerini açın. Buradaki hiçbir şey gerçek bir hesaba bağlı değildir.",
      },
    },
    frame: {
      bannerTitle: { en: "Demo · sample data", tr: "Demo · örnek veriler" },
      bannerBody: {
        en: "This read-only walkthrough is fictional and resets when you leave.",
        tr: "Bu salt okunur tanıtım kurgusaldır ve sayfadan ayrıldığınızda sıfırlanır.",
      },
      panelLabel: { en: "Sample client panel", tr: "Örnek danışan paneli" },
      navigationLabel: { en: "Demo views", tr: "Demo görünümleri" },
      signedInAs: { en: "Sample client", tr: "Örnek danışan" },
    },
    views: [
      { id: "overview", icon: "home", label: { en: "Overview", tr: "Genel bakış" } },
      { id: "programme", icon: "dumbbell", label: { en: "Programme", tr: "Program" } },
      { id: "nutrition", icon: "apple", label: { en: "Nutrition", tr: "Beslenme" } },
      { id: "progress", icon: "chart", label: { en: "Progress", tr: "İlerleme" } },
      { id: "schedule", icon: "calendar", label: { en: "Schedule", tr: "Takvim" } },
    ],
    common: {
      readOnly: { en: "Read only", tr: "Salt okunur" },
      current: { en: "Current", tr: "Güncel" },
      previousMonth: { en: "Previous month", tr: "Önceki ay" },
      nextMonth: { en: "Next month", tr: "Sonraki ay" },
      monthNavigation: { en: "Programme month", tr: "Program ayı" },
      openExercise: { en: "Open exercise guidance", tr: "Egzersiz yönlendirmesini aç" },
      closeExercise: { en: "Close exercise guidance", tr: "Egzersiz yönlendirmesini kapat" },
      videoPreview: { en: "Exercise video preview", tr: "Egzersiz videosu ön izlemesi" },
      designedThumbnail: { en: "Designed sample thumbnail", tr: "Tasarlanmış örnek küçük resim" },
      sets: { en: "Sets", tr: "Set" },
      reps: { en: "Reps", tr: "Tekrar" },
      tempo: { en: "Tempo", tr: "Tempo" },
      rest: { en: "Rest", tr: "Dinlenme" },
      seconds: { en: "sec", tr: "sn" },
      notes: { en: "Coach cue", tr: "Koç notu" },
      minutes: { en: "min", tr: "dk" },
      calories: { en: "Calories", tr: "Kalori" },
      mealTotal: { en: "Meal total", tr: "Öğün toplamı" },
      dailyTotal: { en: "Daily total", tr: "Günlük toplam" },
      dailyTarget: { en: "Daily guide", tr: "Günlük hedef" },
      kcal: { en: "kcal", tr: "kcal" },
      booked: { en: "Booked", tr: "Planlandı" },
      available: { en: "Available", tr: "Uygun" },
      unavailable: { en: "Unavailable", tr: "Uygun değil" },
      close: { en: "Close", tr: "Kapat" },
    },
    client: {
      name: { en: "Deniz Aydın", tr: "Deniz Aydın" },
      initials: "DA",
      goal: {
        en: "Build full-body strength and return to pain-confident running",
        tr: "Tüm vücut kuvvetini geliştirmek ve ağrı kaygısı olmadan koşuya dönmek",
      },
      coach: { en: "Coach: Alişan Alpdoğan", tr: "Koç: Alişan Alpdoğan" },
      memberSince: { en: "Coaching since March 2026", tr: "Mart 2026'dan beri koçluk alıyor" },
      avatarAlt: { en: "Sample profile for Deniz Aydın", tr: "Deniz Aydın için örnek profil" },
    },
    overview: {
      greeting: { en: "Good morning, Deniz.", tr: "Günaydın, Deniz." },
      intro: {
        en: "Here is the shape of your current month and the next coaching touchpoint.",
        tr: "Güncel ayınızın özeti ve sıradaki koçluk adımınız burada.",
      },
      metrics: [
        { value: { en: "3", tr: "3" }, label: { en: "training days", tr: "antrenman günü" } },
        { value: { en: "9", tr: "9" }, label: { en: "guided exercises", tr: "yönlendirmeli egzersiz" } },
        { value: { en: "2,040", tr: "2.040" }, label: { en: "daily kcal plan", tr: "günlük kcal planı" } },
        { value: { en: "−3.6 kg", tr: "−3,6 kg" }, label: { en: "since March", tr: "Mart'tan beri" } },
      ],
      programmeEyebrow: { en: "This month", tr: "Bu ay" },
      programmeTitle: { en: "Strength & capacity", tr: "Kuvvet ve kapasite" },
      programmeBody: {
        en: "Three balanced sessions with controlled lower-body loading and a gradual return to running.",
        tr: "Kontrollü alt vücut yüklenmesi ve koşuya kademeli dönüş içeren üç dengeli seans.",
      },
      openProgramme: { en: "View programme", tr: "Programı görüntüle" },
      appointmentEyebrow: { en: "Next appointment", tr: "Sıradaki randevu" },
      appointmentTitle: { en: "Monthly video check-in", tr: "Aylık görüntülü görüşme" },
      appointmentTime: { en: "Thursday, August 27 · 6:30 PM", tr: "27 Ağustos Perşembe · 18.30" },
      appointmentBody: {
        en: "30 minutes · Review running tolerance and plan September's progression.",
        tr: "30 dakika · Koşu toleransını değerlendirme ve Eylül ilerlemesini planlama.",
      },
      coachNoteEyebrow: { en: "Coach note", tr: "Koç notu" },
      coachNoteTitle: { en: "The trend is moving in the right direction.", tr: "Gidişat doğru yönde ilerliyor." },
      coachNoteBody: {
        en: "Your squat control and monthly consistency both improved. Keep the final two reps smooth; we will add load only when the tempo stays steady.",
        tr: "Squat kontrolünüz ve aylık devamlılığınız gelişti. Son iki tekrarı akıcı tutun; yükü yalnızca tempo sabit kaldığında artıracağız.",
      },
      reviewEyebrow: { en: "Monthly check-in", tr: "Aylık değerlendirme" },
      reviewTitle: { en: "Review by month-end", tr: "Ay bitmeden değerlendirin" },
      reviewBody: {
        en: "During the last seven days of the month, share your energy, pain and session feedback to help shape the next month.",
        tr: "Ayın son yedi gününde enerji, ağrı ve seans geri bildirimlerinizi paylaşarak sonraki ayı şekillendirin.",
      },
      reviewAction: { en: "Send monthly review", tr: "Aylık değerlendirmeyi gönder" },
    },
    programme: {
      eyebrow: { en: "Monthly training programme", tr: "Aylık antrenman programı" },
      title: { en: "A clear plan for every session.", tr: "Her seans için net bir plan." },
      body: {
        en: "Move between months, open any exercise and see the exact set, rep, tempo and coaching cues a client receives.",
        tr: "Aylar arasında geçin, istediğiniz egzersizi açın ve danışanın aldığı set, tekrar, tempo ve koçluk notlarını görün.",
      },
      downloadAction: { en: "Download programme", tr: "Programı indir" },
      months: [
        {
          id: "2026-07",
          label: { en: "July 2026", tr: "Temmuz 2026" },
          phase: { en: "Foundation & control", tr: "Temel ve kontrol" },
          range: { en: "July 1–31", tr: "1–31 Temmuz" },
          summary: {
            en: "Build repeatable movement quality and a comfortable training rhythm.",
            tr: "Tekrarlanabilir hareket kalitesi ve rahat bir antrenman düzeni oluşturun.",
          },
          days: [
            {
              id: "jul-a",
              title: { en: "Leg day", tr: "Bacak günü" },
              focus: { en: "Knee-friendly strength", tr: "Diz dostu kuvvet" },
              duration: 44,
              note: { en: "Leave two calm reps in reserve.", tr: "İki rahat tekrarı yedekte bırakın." },
              exercises: [
                { id: "box-squat", name: { en: "Box squat", tr: "Kutuya squat" }, sets: "3", reps: { en: "8", tr: "8" }, tempo: { en: "3-1-1", tr: "3-1-1" }, rest: { en: "75 sec", tr: "75 sn" }, cue: { en: "Touch the box softly and drive through the whole foot.", tr: "Kutuya yumuşakça dokunun ve tüm ayaktan kuvvet alın." }, tone: "ink" },
                { id: "cable-row", name: { en: "Half-kneeling cable row", tr: "Yarım diz çökerek kablo row" }, sets: "3", reps: { en: "10 / side", tr: "10 / taraf" }, tempo: { en: "2-1-2", tr: "2-1-2" }, rest: { en: "60 sec", tr: "60 sn" }, cue: { en: "Keep the ribs stacked as the elbow travels back.", tr: "Dirsek geriye giderken göğüs kafesini dengede tutun." }, tone: "sage" },
              ],
            },
            {
              id: "jul-b",
              title: { en: "Back day", tr: "Sırt günü" },
              focus: { en: "Push, pull and trunk", tr: "İtiş, çekiş ve gövde" },
              duration: 42,
              note: { en: "Keep shoulder effort below 3 out of 10.", tr: "Omuz zorlanmasını 10 üzerinden 3'ün altında tutun." },
              exercises: [
                { id: "split-squat-supported", name: { en: "Supported split squat", tr: "Destekli split squat" }, sets: "3", reps: { en: "8 / side", tr: "8 / taraf" }, tempo: { en: "3-0-1", tr: "3-0-1" }, rest: { en: "75 sec", tr: "75 sn" }, cue: { en: "Use the support for balance, not to pull yourself up.", tr: "Desteği yukarı çekilmek için değil, denge için kullanın." }, tone: "clay" },
                { id: "incline-press", name: { en: "Incline dumbbell press", tr: "Eğimli dambıl press" }, sets: "3", reps: { en: "10", tr: "10" }, tempo: { en: "2-0-2", tr: "2-0-2" }, rest: { en: "60 sec", tr: "60 sn" }, cue: { en: "Finish with the wrists stacked above the elbows.", tr: "Bilekler dirseklerin üzerinde hizalı şekilde bitirin." }, tone: "ink" },
              ],
            },
            {
              id: "jul-c",
              title: { en: "Core day", tr: "Kor günü" },
              focus: { en: "Hinge and carry", tr: "Kalça menteşesi ve taşıma" },
              duration: 39,
              note: { en: "Move continuously without rushing transitions.", tr: "Geçişleri aceleye getirmeden sürekli hareket edin." },
              exercises: [
                { id: "glute-bridge", name: { en: "Glute bridge", tr: "Kalça köprüsü" }, sets: "3", reps: { en: "12", tr: "12" }, tempo: { en: "2-2-2", tr: "2-2-2" }, rest: { en: "45 sec", tr: "45 sn" }, cue: { en: "Pause at the top without arching the lower back.", tr: "Belinizi çukurlaştırmadan üstte bekleyin." }, tone: "sage" },
                { id: "farmer-carry", name: { en: "Farmer carry", tr: "Çift taraflı ağırlık taşıma" }, sets: "4", reps: { en: "30 m", tr: "30 m" }, tempo: { en: "Steady", tr: "Sabit" }, rest: { en: "45 sec", tr: "45 sn" }, cue: { en: "Walk quietly with tall posture and relaxed shoulders.", tr: "Dik duruş ve rahat omuzlarla sessiz adımlar atın." }, tone: "clay" },
              ],
            },
          ],
        },
        {
          id: "2026-08",
          label: { en: "August 2026", tr: "Ağustos 2026" },
          phase: { en: "Strength & capacity", tr: "Kuvvet ve kapasite" },
          range: { en: "August 1–31", tr: "1–31 Ağustos" },
          summary: {
            en: "Progress strength while building tolerance for short run intervals.",
            tr: "Kısa koşu aralıklarına tolerans geliştirirken kuvveti ilerletin.",
          },
          days: [
            {
              id: "aug-a",
              title: { en: "Leg day", tr: "Bacak günü" },
              focus: { en: "Controlled loading", tr: "Kontrollü yüklenme" },
              duration: 48,
              note: { en: "Add load only if every rep keeps the same depth.", tr: "Yalnızca her tekrar aynı derinlikteyse yük ekleyin." },
              exercises: [
                { id: "goblet-squat", name: { en: "Goblet squat", tr: "Goblet squat" }, sets: "4", reps: { en: "8", tr: "8" }, tempo: { en: "3-1-1", tr: "3-1-1" }, rest: { en: "90 sec", tr: "90 sn" }, cue: { en: "Keep pressure through heel, big toe and little toe.", tr: "Topuk, başparmak ve küçük parmakta basıncı koruyun." }, tone: "ink" },
                { id: "chest-row", name: { en: "Chest-supported row", tr: "Göğüs destekli row" }, sets: "4", reps: { en: "10", tr: "10" }, tempo: { en: "2-1-2", tr: "2-1-2" }, rest: { en: "75 sec", tr: "75 sn" }, cue: { en: "Lead with the elbows and keep the neck relaxed.", tr: "Hareketi dirseklerle başlatın ve boynu rahat tutun." }, tone: "sage" },
              ],
            },
            {
              id: "aug-b",
              title: { en: "Chest & back day", tr: "Göğüs ve sırt günü" },
              focus: { en: "Posterior chain", tr: "Arka zincir" },
              duration: 46,
              note: { en: "Stop the set if hamstring tension changes to back strain.", tr: "Arka bacak gerilimi bel zorlanmasına dönüşürse seti bırakın." },
              exercises: [
                { id: "rdl", name: { en: "Romanian deadlift", tr: "Romanian deadlift" }, sets: "4", reps: { en: "8", tr: "8" }, tempo: { en: "3-0-1", tr: "3-0-1" }, rest: { en: "90 sec", tr: "90 sn" }, cue: { en: "Push the hips back and keep the weights close to the legs.", tr: "Ağırlıkları bacaklara yakın tutarak kalçayı geriye gönderin." }, tone: "clay" },
                { id: "half-kneeling-press", name: { en: "Half-kneeling press", tr: "Yarım diz çökerek press" }, sets: "3", reps: { en: "9 / side", tr: "9 / taraf" }, tempo: { en: "2-0-2", tr: "2-0-2" }, rest: { en: "60 sec", tr: "60 sn" }, cue: { en: "Exhale gently as the arm reaches overhead.", tr: "Kol yukarı uzanırken yumuşakça nefes verin." }, tone: "ink" },
              ],
            },
            {
              id: "aug-c",
              title: { en: "Mobility day", tr: "Mobilite günü" },
              focus: { en: "Single-leg control", tr: "Tek bacak kontrolü" },
              duration: 43,
              note: { en: "Finish with six rounds of one-minute easy run intervals.", tr: "Altı tur bir dakikalık rahat koşu aralığıyla bitirin." },
              exercises: [
                { id: "step-up", name: { en: "Low box step-up", tr: "Alçak kutuya step-up" }, sets: "3", reps: { en: "10 / side", tr: "10 / taraf" }, tempo: { en: "2-1-1", tr: "2-1-1" }, rest: { en: "60 sec", tr: "60 sn" }, cue: { en: "Control the lowering and keep the pelvis level.", tr: "Aşağı inişi kontrol edin ve leğen kemiğini dengede tutun." }, tone: "sage" },
                { id: "dead-bug", name: { en: "Dead bug with band", tr: "Bantla dead bug" }, sets: "3", reps: { en: "8 / side", tr: "8 / taraf" }, tempo: { en: "Slow", tr: "Yavaş" }, rest: { en: "45 sec", tr: "45 sn" }, cue: { en: "Move only as far as the ribs stay quiet.", tr: "Yalnızca göğüs kafesi sabit kaldığı mesafede hareket edin." }, tone: "clay" },
              ],
            },
          ],
        },
        {
          id: "2026-09",
          label: { en: "September 2026", tr: "Eylül 2026" },
          phase: { en: "Build & consolidate", tr: "Gelişim ve pekiştirme" },
          range: { en: "September 1–30", tr: "1–30 Eylül" },
          summary: {
            en: "Turn the new movement capacity into steady, confident work.",
            tr: "Yeni hareket kapasitesini istikrarlı ve güvenli çalışmaya dönüştürün.",
          },
          days: [
            {
              id: "sep-a",
              title: { en: "Leg day", tr: "Bacak günü" },
              focus: { en: "Leg strength", tr: "Bacak kuvveti" },
              duration: 50,
              note: { en: "Match the working range on both sides.", tr: "Her iki tarafta aynı çalışma aralığını koruyun." },
              exercises: [
                { id: "ffe-split-squat", name: { en: "Front-foot elevated split squat", tr: "Ön ayak yükseltilmiş split squat" }, sets: "4", reps: { en: "8 / side", tr: "8 / taraf" }, tempo: { en: "3-1-1", tr: "3-1-1" }, rest: { en: "90 sec", tr: "90 sn" }, cue: { en: "Let the front knee travel while the heel stays grounded.", tr: "Topuk yerde kalırken ön dizin ilerlemesine izin verin." }, tone: "ink" },
                { id: "lat-pulldown", name: { en: "Neutral-grip lat pulldown", tr: "Nötr tutuş lat pulldown" }, sets: "4", reps: { en: "9", tr: "9" }, tempo: { en: "2-1-2", tr: "2-1-2" }, rest: { en: "75 sec", tr: "75 sn" }, cue: { en: "Bring the elbows toward the side pockets.", tr: "Dirsekleri yan ceplere doğru çekin." }, tone: "sage" },
              ],
            },
            {
              id: "sep-b",
              title: { en: "Chest & back day", tr: "Göğüs ve sırt günü" },
              focus: { en: "Strength endurance", tr: "Kuvvette dayanıklılık" },
              duration: 47,
              note: { en: "Keep one strong rep in reserve on the final set.", tr: "Son sette bir güçlü tekrarı yedekte bırakın." },
              exercises: [
                { id: "hip-thrust", name: { en: "Hip thrust", tr: "Hip thrust" }, sets: "4", reps: { en: "10", tr: "10" }, tempo: { en: "2-2-1", tr: "2-2-1" }, rest: { en: "90 sec", tr: "90 sn" }, cue: { en: "Finish with the ribs down and hips fully extended.", tr: "Göğüs kafesi aşağıda ve kalça tam açık şekilde bitirin." }, tone: "clay" },
                { id: "incline-push-up", name: { en: "Incline push-up", tr: "Yükseltide şınav" }, sets: "4", reps: { en: "8–12", tr: "8–12" }, tempo: { en: "2-0-1", tr: "2-0-1" }, rest: { en: "60 sec", tr: "60 sn" }, cue: { en: "Move the chest and hips as one unit.", tr: "Göğüs ve kalçayı tek parça halinde hareket ettirin." }, tone: "ink" },
              ],
            },
            {
              id: "sep-c",
              title: { en: "Core day", tr: "Kor günü" },
              focus: { en: "Hinge and anti-rotation", tr: "Kalça menteşesi ve rotasyon kontrolü" },
              duration: 45,
              note: { en: "Use crisp technique before increasing pace.", tr: "Hızı artırmadan önce tekniği net tutun." },
              exercises: [
                { id: "kb-deadlift", name: { en: "Kettlebell deadlift", tr: "Kettlebell deadlift" }, sets: "4", reps: { en: "10", tr: "10" }, tempo: { en: "2-0-1", tr: "2-0-1" }, rest: { en: "75 sec", tr: "75 sn" }, cue: { en: "Create tension before the bell leaves the floor.", tr: "Kettlebell yerden ayrılmadan önce gövdede gerginlik oluşturun." }, tone: "sage" },
                { id: "pallof", name: { en: "Pallof press", tr: "Pallof press" }, sets: "3", reps: { en: "10 / side", tr: "10 / taraf" }, tempo: { en: "2-2-2", tr: "2-2-2" }, rest: { en: "45 sec", tr: "45 sn" }, cue: { en: "Keep the sternum and belt buckle facing forward.", tr: "Göğüs kemiği ve kemer tokasını öne dönük tutun." }, tone: "clay" },
              ],
            },
          ],
        },
      ],
    },
    nutrition: {
      eyebrow: { en: "Daily nutrition plan", tr: "Günlük beslenme planı" },
      title: { en: "Simple meals with useful context.", tr: "Faydalı bağlamla sade öğünler." },
      body: {
        en: "Meals follow the same food-and-portion structure as the client library, with calories and a clear daily total.",
        tr: "Öğünler danışan kütüphanesindeki besin ve porsiyon yapısını izler; kalori ve günlük toplam açıkça gösterilir.",
      },
      day: { en: "Monday · Training day", tr: "Pazartesi · Antrenman günü" },
      summaryTitle: { en: "Daily guide", tr: "Günlük rehber" },
      macros: [
        { value: "142 g", label: { en: "Protein", tr: "Protein" } },
        { value: "220 g", label: { en: "Carbohydrate", tr: "Karbonhidrat" } },
        { value: "64 g", label: { en: "Fat", tr: "Yağ" } },
      ],
      totalCalories: 2040,
      targetCalories: 2100,
      coachNote: {
        en: "Training is after work today. Keep the afternoon snack 60–90 minutes before the session and add water through the day.",
        tr: "Antrenman bugün işten sonra. İkindi öğününü seanstan 60–90 dakika önce tüketin ve gün boyunca su içmeyi sürdürün.",
      },
      coachNoteLabel: { en: "Coach note", tr: "Koç notu" },
      meals: [
        {
          id: "breakfast",
          time: "08:00",
          name: { en: "Greek yogurt breakfast bowl", tr: "Süzme yoğurtlu kahvaltı kasesi" },
          items: [
            { name: { en: "Greek yogurt", tr: "Süzme yoğurt" }, portion: { en: "250 g", tr: "250 g" }, calories: 190 },
            { name: { en: "Rolled oats", tr: "Yulaf ezmesi" }, portion: { en: "45 g", tr: "45 g" }, calories: 170 },
            { name: { en: "Blueberries", tr: "Yaban mersini" }, portion: { en: "100 g", tr: "100 g" }, calories: 57 },
            { name: { en: "Walnuts", tr: "Ceviz" }, portion: { en: "15 g", tr: "15 g" }, calories: 98 },
          ],
          total: 515,
        },
        {
          id: "snack",
          time: "16:30",
          name: { en: "Pre-training snack", tr: "Antrenman öncesi ara öğün" },
          items: [
            { name: { en: "Banana", tr: "Muz" }, portion: { en: "1 medium", tr: "1 orta boy" }, calories: 105 },
            { name: { en: "Kefir", tr: "Kefir" }, portion: { en: "250 ml", tr: "250 ml" }, calories: 125 },
          ],
          total: 230,
        },
        {
          id: "lunch",
          time: "12:30",
          name: { en: "Chicken, rice & salad", tr: "Tavuk, pilav ve salata" },
          items: [
            { name: { en: "Grilled chicken breast", tr: "Izgara tavuk göğsü" }, portion: { en: "170 g", tr: "170 g" }, calories: 280 },
            { name: { en: "Cooked basmati rice", tr: "Pişmiş basmati pirinci" }, portion: { en: "180 g", tr: "180 g" }, calories: 235 },
            { name: { en: "Seasonal salad + olive oil", tr: "Mevsim salatası + zeytinyağı" }, portion: { en: "1 bowl", tr: "1 kase" }, calories: 120 },
          ],
          total: 635,
        },
        {
          id: "dinner",
          time: "20:15",
          name: { en: "Salmon & roasted vegetables", tr: "Somon ve fırın sebze" },
          items: [
            { name: { en: "Baked salmon", tr: "Fırında somon" }, portion: { en: "160 g", tr: "160 g" }, calories: 330 },
            { name: { en: "Roasted potatoes", tr: "Fırın patates" }, portion: { en: "220 g", tr: "220 g" }, calories: 230 },
            { name: { en: "Roasted vegetables", tr: "Fırın sebze" }, portion: { en: "2 cups", tr: "2 su bardağı" }, calories: 100 },
          ],
          total: 660,
        },
      ],
    },
    progress: {
      eyebrow: { en: "Progress & measurements", tr: "İlerleme ve ölçümler" },
      title: { en: "Trends, not isolated numbers.", tr: "Tekil sayılar değil, gidişat." },
      body: {
        en: "Six months of consistent sample measurements make the direction visible without turning one number into a verdict.",
        tr: "Altı aylık tutarlı örnek ölçümler, tek bir sayıyı hükme dönüştürmeden gidişatı görünür kılar.",
      },
      chartLabel: { en: "Weight trend from March to August 2026", tr: "Mart–Ağustos 2026 kilo değişimi" },
      chartSummary: { en: "Weight gradually moved from 78.4 to 74.8 kilograms.", tr: "Kilo kademeli olarak 78,4'ten 74,8 kilograma ilerledi." },
      historyTitle: { en: "Measurement history", tr: "Ölçüm geçmişi" },
      weight: { en: "Weight", tr: "Kilo" },
      waist: { en: "Waist", tr: "Bel" },
      hip: { en: "Hip", tr: "Kalça" },
      chest: { en: "Chest", tr: "Göğüs" },
      bmi: { en: "BMI reference", tr: "BKİ referansı" },
      bmiValue: { en: "25.3", tr: "25,3" },
      bmiContext: { en: "Just above the reference range", tr: "Referans aralığının hemen üzerinde" },
      bmiNote: {
        en: "One planning signal among many. Training history, strength, energy and how you feel matter too.",
        tr: "Planlamadaki birçok göstergeden yalnızca biri. Antrenman geçmişi, kuvvet, enerji ve nasıl hissettiğiniz de önemlidir.",
      },
      records: [
        { date: "2026-03-02", dateLabel: { en: "Mar 2", tr: "2 Mar" }, weight: 78.4, waist: 89.0, hip: 101.5, chest: 96.0 },
        { date: "2026-04-01", dateLabel: { en: "Apr 1", tr: "1 Nis" }, weight: 77.8, waist: 88.0, hip: 101.0, chest: 96.2 },
        { date: "2026-05-04", dateLabel: { en: "May 4", tr: "4 May" }, weight: 77.1, waist: 87.0, hip: 100.4, chest: 96.5 },
        { date: "2026-06-01", dateLabel: { en: "Jun 1", tr: "1 Haz" }, weight: 76.3, waist: 85.8, hip: 99.6, chest: 96.8 },
        { date: "2026-07-06", dateLabel: { en: "Jul 6", tr: "6 Tem" }, weight: 75.5, waist: 84.6, hip: 98.9, chest: 97.2 },
        { date: "2026-08-03", dateLabel: { en: "Aug 3", tr: "3 Ağu" }, weight: 74.8, waist: 83.5, hip: 98.2, chest: 97.5 },
      ],
    },
    schedule: {
      eyebrow: { en: "Appointments & availability", tr: "Randevu ve uygunluk" },
      title: { en: "The next conversation stays clear.", tr: "Sıradaki görüşme net kalır." },
      body: {
        en: "See the booked coaching call and a read-only view of the week's sample availability.",
        tr: "Planlanmış koçluk görüşmesini ve haftanın örnek uygunluk durumunu salt okunur olarak görün.",
      },
      weekLabel: { en: "August 24–30, 2026", tr: "24–30 Ağustos 2026" },
      appointmentTitle: { en: "Monthly video check-in", tr: "Aylık görüntülü görüşme" },
      appointmentDate: { en: "Thursday, August 27", tr: "27 Ağustos Perşembe" },
      appointmentTime: { en: "6:30–7:00 PM", tr: "18.30–19.00" },
      appointmentNote: {
        en: "Agenda: running tolerance, August review and September progression.",
        tr: "Gündem: koşu toleransı, Ağustos değerlendirmesi ve Eylül ilerlemesi.",
      },
      availabilityTitle: { en: "Coach availability", tr: "Koç uygunluğu" },
      availabilityNote: {
        en: "Availability is shown for context. Changes are disabled in this public demo.",
        tr: "Uygunluk bilgi amaçlı gösterilir. Bu herkese açık demoda değişiklik yapılamaz.",
      },
      changeAction: { en: "Request a different time", tr: "Farklı bir saat talep et" },
      days: [
        { id: "mon", day: { en: "Mon", tr: "Pzt" }, date: "24", status: "unavailable", time: { en: "Off", tr: "Kapalı" } },
        { id: "tue", day: { en: "Tue", tr: "Sal" }, date: "25", status: "available", time: { en: "5:30 PM", tr: "17.30" } },
        { id: "wed", day: { en: "Wed", tr: "Çar" }, date: "26", status: "available", time: { en: "7:00 PM", tr: "19.00" } },
        { id: "thu", day: { en: "Thu", tr: "Per" }, date: "27", status: "booked", time: { en: "6:30 PM", tr: "18.30" } },
        { id: "fri", day: { en: "Fri", tr: "Cum" }, date: "28", status: "unavailable", time: { en: "Off", tr: "Kapalı" } },
        { id: "sat", day: { en: "Sat", tr: "Cmt" }, date: "29", status: "available", time: { en: "10:00 AM", tr: "10.00" } },
        { id: "sun", day: { en: "Sun", tr: "Paz" }, date: "30", status: "unavailable", time: { en: "Off", tr: "Kapalı" } },
      ],
    },
    actionDialog: {
      eyebrow: { en: "Demo action", tr: "Demo işlemi" },
      title: { en: "This walkthrough is read only.", tr: "Bu tanıtım salt okunurdur." },
      body: {
        en: "In a real client account, this control would save or request the change. The demo never sends data or starts a download.",
        tr: "Gerçek bir danışan hesabında bu kontrol değişikliği kaydeder veya talep ederdi. Demo hiçbir veri göndermez ve indirme başlatmaz.",
      },
      action: { en: "Book a free call", tr: "Ücretsiz görüşme al" },
    },
    closing: {
      eyebrow: { en: "Ready for your own plan?", tr: "Kendi planına hazır mısın?" },
      title: { en: "Start with a free 30-minute call.", tr: "Ücretsiz 30 dakikalık görüşmeyle başla." },
      body: {
        en: "Talk through your goals with Alişan. No payment, no commitment. He replies on weekdays within 24 hours.",
        tr: "Hedeflerini Alişan'la konuş. Ödeme yok, taahhüt yok. Hafta içi 24 saat içinde dönüş yapar.",
      },
      action: { en: "Book a free call", tr: "Ücretsiz görüşme al" },
    },
  },
  // Pricing config: the home page (hero, plan) and the assessment form read it.
  pricing: {
    plans: [
      {
        id: "monthly",
        name: { en: "Monthly", tr: "Aylık" },
        price: {
          en: { amount: 120, currency: "CAD", period: "month" },
          tr: { amount: 120, currency: "CAD", period: "month" },
        },
      },
    ],
  },
  assessment: {
    metaTitle: {
      en: "Assessment | Train with Alisan",
      tr: "Değerlendirme | Train with Alisan",
    },
    metaDescription: {
      en: "Tell Alişan about your goals, training background and current needs.",
      tr: "Hedeflerini, antrenman geçmişini ve mevcut ihtiyaçlarını Alişan'la paylaş.",
    },
    eyebrow: { en: "Your starting point", tr: "Başlangıç noktan" },
    title: {
      en: "A thoughtful plan starts with the full picture.",
      tr: "Özenli bir plan, bütünü görmekle başlar.",
    },
    intro: {
      en: "Share the context Alişan needs to understand where you are, what you want to change and how training can fit your life.",
      tr: "Alişan'ın bulunduğun noktayı, değiştirmek istediklerini ve antrenmanın hayatına nasıl uyabileceğini anlaması için gereken bilgileri paylaş.",
    },
    formLabel: { en: "Assessment request form", tr: "Değerlendirme talep formu" },
    progressLabel: { en: "Form progress", tr: "Form ilerlemesi" },
    progressTemplate: {
      en: "Step {current} of {total}",
      tr: "{total} adımın {current}. adımı",
    },
    requiredNote: {
      en: "Fields marked with * are required.",
      tr: "* ile işaretli alanlar zorunludur.",
    },
    honeypotLabel: { en: "Website", tr: "Web sitesi" },
    optional: { en: "Optional", tr: "İsteğe bağlı" },
    // /assessment?prep=1 right after a free call was booked (lib/prep.ts):
    // name and email come from the booking; {when} is the call, in the visitor's zone.
    prep: {
      contactTitle: { en: "Confirm your details", tr: "Bilgilerini kontrol et" },
      successTitle: {
        en: "Thanks. Alişan will read this before your call on {when}.",
        tr: "Teşekkürler. Alişan bunu {when} görüşmenden önce okuyacak.",
      },
    },
    privacyLink: { en: "How your data is handled", tr: "Verilerin nasıl kullanılıyor" },
    steps: [
      {
        short: { en: "Contact", tr: "İletişim" },
        title: { en: "How can Alişan reach you?", tr: "Alişan sana nasıl ulaşabilir?" },
        intro: {
          en: "Start with the essentials. Your details are used only to respond to this request.",
          tr: "Temel bilgilerle başla. Bilgilerin yalnızca bu talebe yanıt vermek için kullanılır.",
        },
      },
      {
        short: { en: "Body & goal", tr: "Beden ve hedef" },
        title: { en: "What are you working toward?", tr: "Neye doğru ilerliyorsun?" },
        intro: {
          en: "A little context helps shape a realistic first conversation.",
          tr: "Biraz bağlam, gerçekçi bir ilk görüşme hazırlamaya yardımcı olur.",
        },
      },
      {
        short: { en: "Training", tr: "Antrenman" },
        title: { en: "What does training look like today?", tr: "Bugünkü antrenman düzenin nasıl?" },
        intro: {
          en: "There is no ideal answer, only the setup you can use consistently.",
          tr: "İdeal bir yanıt yok; önemli olan sürdürülebilir biçimde kullanabildiğin düzen.",
        },
      },
      {
        short: { en: "Health", tr: "Sağlık" },
        title: { en: "What should the program respect?", tr: "Program neleri dikkate almalı?" },
        intro: {
          en: "Share only what feels relevant to planning safe, appropriate training.",
          tr: "Güvenli ve uygun bir antrenman planı için yalnızca ilgili gördüğün bilgileri paylaş.",
        },
      },
      {
        short: { en: "Review", tr: "Kontrol" },
        title: { en: "Review and send your request.", tr: "Talebini kontrol edip gönder." },
        intro: {
          en: "Check the summary, add anything else Alişan should know, then send it securely.",
          tr: "Özeti kontrol et, Alişan'ın bilmesi gereken başka bir şey varsa ekle ve güvenle gönder.",
        },
      },
    ],
    plan: {
      confirmed: { en: "Coaching plan", tr: "Koçluk planı" },
    },
    fields: {
      fullName: { label: { en: "Full name", tr: "Ad soyad" }, placeholder: { en: "Your full name", tr: "Adın ve soyadın" } },
      email: { label: { en: "Email", tr: "E-posta" }, placeholder: { en: "you@example.com", tr: "sen@ornek.com" } },
      phone: { label: { en: "Phone", tr: "Telefon" }, placeholder: { en: "+1 416 555 0123", tr: "+90 555 555 55 55" } },
      country: { label: { en: "Country", tr: "Ülke" }, placeholder: { en: "Canada", tr: "Türkiye" } },
      city: { label: { en: "City", tr: "Şehir" }, placeholder: { en: "Toronto", tr: "İstanbul" } },
      birthYear: { label: { en: "Birth year", tr: "Doğum yılı" }, placeholder: { en: "1990", tr: "1990" } },
      sex: { label: { en: "Sex", tr: "Cinsiyet" } },
      height: { label: { en: "Height (cm)", tr: "Boy (cm)" }, placeholder: { en: "175", tr: "175" } },
      weight: { label: { en: "Weight (kg)", tr: "Kilo (kg)" }, placeholder: { en: "72", tr: "72" } },
      biggestExpectation: { label: { en: "What is your biggest expectation from me?", tr: "Benden en büyük beklentin ne?" } },
      primaryGoal: { label: { en: "Primary goal", tr: "Ana hedef" }, placeholder: { en: "What would meaningful progress look like for you?", tr: "Senin için anlamlı ilerleme nasıl görünürdü?" } },
      experience: { label: { en: "Training experience", tr: "Antrenman deneyimi" } },
      days: { label: { en: "Preferred days per week", tr: "Haftada tercih edilen gün sayısı" }, placeholder: { en: "Choose", tr: "Seç" } },
      equipment: { label: { en: "Equipment access", tr: "Ekipman erişimi" } },
      injury: { label: { en: "Injury or pain history", tr: "Sakatlık veya ağrı geçmişi" }, placeholder: { en: "Past injuries, current pain, surgery or movement concerns…", tr: "Geçmiş sakatlıklar, mevcut ağrı, ameliyat veya hareketle ilgili endişeler…" } },
      medical: { label: { en: "Relevant medical notes", tr: "İlgili tıbbi notlar" }, placeholder: { en: "Conditions, medication or guidance from a clinician that may affect training…", tr: "Antrenmanı etkileyebilecek durumlar, ilaçlar veya bir uzmanın yönlendirmeleri…" } },
      message: { label: { en: "Anything else?", tr: "Eklemek istediğin başka bir şey var mı?" }, placeholder: { en: "Questions, schedule considerations or context you would like Alişan to know…", tr: "Soruların, programla ilgili koşulların veya Alişan'ın bilmesini istediğin diğer bilgiler…" } },
    },
    options: {
      choose: { en: "Choose an option", tr: "Bir seçenek belirle" },
      sex: [
        { value: "female", label: { en: "Female", tr: "Kadın" } },
        { value: "male", label: { en: "Male", tr: "Erkek" } },
        { value: "non-binary", label: { en: "Non-binary", tr: "İkili olmayan" } },
        { value: "prefer-not-to-say", label: { en: "Prefer not to say", tr: "Belirtmek istemiyorum" } },
      ],
      experience: [
        { value: "none", label: { en: "No consistent experience yet", tr: "Henüz düzenli deneyimim yok" } },
        { value: "under-1y", label: { en: "Under 1 year", tr: "1 yıldan az" } },
        { value: "1-3y", label: { en: "1–3 years", tr: "1–3 yıl" } },
        { value: "3y-plus", label: { en: "3+ years", tr: "3+ yıl" } },
      ],
      equipment: [
        { value: "full-gym", label: { en: "Full gym", tr: "Tam donanımlı spor salonu" } },
        { value: "home-basic", label: { en: "Basic home equipment", tr: "Temel ev ekipmanları" } },
        { value: "none", label: { en: "No equipment", tr: "Ekipman yok" } },
        { value: "other", label: { en: "Another setup", tr: "Başka bir düzen" } },
      ],
    },
    healthPrivacy: {
      en: "This information is used only to prepare an appropriate program and is seen only by Alişan.",
      tr: "Bu bilgiler yalnızca uygun bir program hazırlamak için kullanılır ve sadece Alişan tarafından görülür.",
    },
    review: {
      contact: { en: "Contact", tr: "İletişim" },
      profile: { en: "Body & goal", tr: "Beden ve hedef" },
      training: { en: "Training", tr: "Antrenman" },
      health: { en: "Health context", tr: "Sağlık bağlamı" },
      plan: { en: "Plan", tr: "Plan" },
      notProvided: { en: "Not provided", tr: "Belirtilmedi" },
    },
    consent: {
      en: "I consent to Alişan using the information in this request to contact me and assess whether the coaching service is appropriate for me.",
      tr: "Alişan'ın bu talepteki bilgileri benimle iletişime geçmek ve koçluk hizmetinin bana uygun olup olmadığını değerlendirmek için kullanmasına onay veriyorum.",
    },
    actions: {
      back: { en: "Back", tr: "Geri" },
      next: { en: "Continue", tr: "Devam et" },
      submit: { en: "Send assessment request", tr: "Değerlendirme talebini gönder" },
      submitting: { en: "Sending securely…", tr: "Güvenle gönderiliyor…" },
      edit: { en: "Edit", tr: "Düzenle" },
      editSection: { en: "Edit {section}", tr: "{section} bölümünü düzenle" },
    },
    validation: {
      requiredName: { en: "Enter your full name.", tr: "Adını ve soyadını gir." },
      invalidEmail: { en: "Enter a valid email address.", tr: "Geçerli bir e-posta adresi gir." },
      requiredExpectation: { en: "Please share your biggest expectation (up to 1,500 characters).", tr: "Lütfen en büyük beklentini paylaş (en fazla 1.500 karakter)." },
      requiredGoal: { en: "Tell us your primary goal.", tr: "Ana hedefini paylaş." },
      requiredConsent: { en: "Consent is required before sending.", tr: "Göndermeden önce onay vermen gerekir." },
      invalidValue: { en: "Check this value and try again.", tr: "Bu değeri kontrol edip yeniden dene." },
      generic: { en: "We could not send your request. Your answers are still here. Please try again.", tr: "Talebin gönderilemedi. Yanıtların korunuyor; lütfen yeniden dene." },
    },
    success: {
      eyebrow: { en: "Request received", tr: "Talep alındı" },
      title: { en: "Thank you. Alişan will take it from here.", tr: "Teşekkürler. Bundan sonrasını Alişan üstlenecek." },
      body: { en: "Alişan will personally review your request and contact you by email or phone within 24 hours on weekdays.", tr: "Alişan talebini bizzat inceleyecek ve hafta içi 24 saat içinde e-posta veya telefonla seninle iletişime geçecek." },
      nextTitle: { en: "What happens next", tr: "Bundan sonra ne olur" },
      nextSteps: [
        { en: "Your goals and training context are reviewed.", tr: "Hedeflerin ve antrenman bağlamın incelenir." },
        { en: "Alişan contacts you to discuss fit and next steps.", tr: "Alişan uygunluğu ve sonraki adımları görüşmek için seninle iletişime geçer." },
        { en: "If you decide to continue, account setup is handled together.", tr: "Devam etmeye karar verirsen hesap kurulumu birlikte tamamlanır." },
      ],
      homeLink: { en: "Back to the main page", tr: "Ana sayfaya dön" },
    },
  },
  privacy: {
    // The page name: the title is "Privacy | Train with Alisan" (pageTitle).
    page: { en: "Privacy", tr: "Gizlilik" },
    description: {
      en: "What the free-call booking and the assessment collect, why, where it is stored, who sees it, how long it is kept and how to ask for deletion.",
      tr: "Ücretsiz görüşme ve değerlendirme formunun hangi bilgileri neden topladığı, nerede saklandığı, kimin gördüğü, ne kadar tutulduğu ve nasıl sildirebileceğin.",
    },
    eyebrow: { en: "Privacy", tr: "Gizlilik" },
    title: { en: "Your data, in plain words.", tr: "Verilerin, sade bir dille." },
    intro: {
      en: "This page covers the free-call booking and the assessment form on this site, and what is kept when you train with a program here.",
      tr: "Bu sayfa, bu sitedeki ücretsiz görüşme randevusunu, değerlendirme formunu ve buradaki bir programla çalışırken neyin tutulduğunu kapsar.",
    },
    sections: [
      {
        heading: { en: "What we collect", tr: "Ne topluyoruz" },
        body: {
          en: "The free-call booking asks for your name, your email and your time zone. The assessment asks for your name and email, any contact details you choose to add, and your answers about your goal, your training and any pain or health notes you share.",
          tr: "Ücretsiz görüşme için adın, e-postan ve saat dilimin istenir. Değerlendirme formu adını ve e-postanı, eklemek istediğin diğer iletişim bilgilerini ve hedefin, antrenmanın, varsa ağrın ya da sağlığınla ilgili verdiğin cevapları ister.",
        },
      },
      {
        heading: { en: "Why", tr: "Neden" },
        body: {
          en: "Only to schedule your call and to prepare for it, so the call gets straight to the point. Nothing is sold or shared for advertising.",
          tr: "Yalnızca görüşmeni planlamak ve ona hazırlanmak için, böylece görüşme doğrudan konuya girer. Hiçbir bilgi satılmaz ya da reklam için paylaşılmaz.",
        },
      },
      {
        heading: { en: "Where it is stored", tr: "Nerede saklanıyor" },
        body: {
          en: "In this site's database at Supabase, a hosted database service. It travels there over an encrypted connection.",
          tr: "Bu sitenin Supabase'teki veritabanında. Supabase, barındırılan bir veritabanı hizmetidir. Bilgilerin oraya şifreli bir bağlantıyla gider.",
        },
      },
      {
        heading: { en: "Your workouts", tr: "Antrenmanların" },
        body: {
          en: "If you train with a program here, we keep the days you opened it and your workouts, an unfinished one too: when, how long and which exercises. In the app only you and Alişan see them. Ask him to remove them and he will.",
          tr: "Buradaki bir programla çalışıyorsan, programı açtığın günleri ve antrenmanlarını, yarım kalanı da tutuyoruz: ne zaman, ne kadar sürdü ve hangi hareketler. Uygulamada bunları yalnızca sen ve Alişan görür. Silinmesini istersen ona söylemen yeter.",
        },
      },
      {
        heading: { en: "Pain reports", tr: "Ağrı bildirimleri" },
        body: {
          en: "If you tell us an exercise hurts, we keep the exercise, how much it hurt, when, and any words you add. This is health information, so in the app only you and Alişan see it. You can remove a report yourself on that day's workout screen, or ask Alişan to remove it later.",
          tr: "Bir hareketin ağrı yaptığını bildirirsen hareketi, ne kadar ağrıdığını, zamanını ve eklediğin sözleri tutuyoruz. Bu bir sağlık bilgisidir, bu yüzden uygulamada yalnızca sen ve Alişan görür. Bildirimi o günkü antrenman ekranında kendin kaldırabilir ya da sonradan Alişan'dan silmesini isteyebilirsin.",
        },
      },
      {
        heading: { en: "Who sees it", tr: "Kim görüyor" },
        body: {
          en: "Alişan. The developer who maintains this site can access the database for technical support, and the services that host the site (Supabase, Vercel) store it for him. Nobody else.",
          tr: "Alişan. Bu siteyi yöneten geliştirici teknik destek için veritabanına erişebilir; siteyi barındıran hizmetler (Supabase, Vercel) bilgileri Alişan adına saklar. Başka kimse görmez.",
        },
      },
      {
        heading: { en: "How long it is kept", tr: "Ne kadar tutuluyor" },
        body: {
          en: "As long as it is needed for your call and, if you start coaching, for your coaching. You can ask for it to be deleted at any time.",
          tr: "Görüşmen için ve koçluğa başlarsan koçluğun için gerektiği sürece. İstediğin zaman silinmesini isteyebilirsin.",
        },
      },
      {
        heading: { en: "How to ask for deletion", tr: "Silinmesini nasıl istersin" },
        // {contact} is PRIVACY_CONTACT (brand.ts); `bodyNoContact` is used while it is empty.
        body: {
          en: "Email {contact} and your booking and your answers are deleted.",
          tr: "{contact} adresine e-posta gönder; randevun ve cevapların silinir.",
        },
        bodyNoContact: {
          en: "Tell Alişan during your call and your booking and your answers are deleted.",
          tr: "Görüşmende Alişan'a söyle; randevun ve cevapların silinir.",
        },
      },
    ],
  },
  footer: {
    navLabel: { en: "Footer navigation", tr: "Alt bilgi navigasyonu" },
    links: [
      { href: "/#plans", label: { en: "Plan", tr: "Plan" } },
      { href: "/#book", label: { en: "Free call", tr: "Ücretsiz görüşme" } },
      { href: "/login", label: { en: "Log in", tr: "Giriş" } },
      { href: "/privacy", label: { en: "Privacy", tr: "Gizlilik" } },
    ],
    socialLabel: { en: "Social media", tr: "Sosyal medya" },
    // Shown only for the SOCIAL_LINKS (brand.ts) that have a URL.
    socialNames: { instagram: "Instagram", youtube: "YouTube", whatsapp: "WhatsApp" },
    copyright: {
      en: "© {year} {brand}",
      tr: "© {year} {brand}",
    },
    serviceNote: {
      en: "Working with clients in Türkiye and Canada, in Turkish and English.",
      tr: "Türkiye ve Kanada'daki danışanlarla Türkçe ve İngilizce çalışır.",
    },
  },
} as const;

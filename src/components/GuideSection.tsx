import { Clock, Flashlight, Smartphone, Sun } from 'lucide-react';
import type { Locale } from '../lib/i18n.ts';

interface GuideSectionProps {
  locale: Locale;
}

export function GuideSection({ locale }: GuideSectionProps) {
  const isKu = locale === 'ku';

  const steps = isKu
    ? [
        {
          icon: Sun,
          title: '١. ڕۆناهیا شاشەیێ ل سەر ١٠٠٪ بدانە',
          body: 'بۆ کو ڕۆناهیا سور و سپی ب تەمامی بهێز بیت، پێش دەستپێکرنێ ڕۆناهیا شاشەیا مۆبایلا خۆ ببە سەرئەڤرۆ هەتا دوماهیکێ.',
        },
        {
          icon: Flashlight,
          title: '٢. دوگمەیا ئامادەکرنا فلاشێ دابگرە',
          body: 'ل پێش دەستپێکرنێ، دەستێ خۆ ل سەر "ئامادەکرنا فلاشێ و شاشەیێ" بدە دا شاشە نەڤەمریت و مۆلەتا فلاشا کامیرایێ بهێتە دان.',
        },
        {
          icon: Clock,
          title: '٣. چاڤەڕێی دەمێ دیارکری یان ئەدمینی بە',
          body: 'سێرڤەر دەمژمێرا هەمو مۆبایلان ب میلی چرکە ڕێکدئێخیت. دەمێ گەهشتە سفرێ یان ئەدمینی هەلکر، هەمو د ئێک چرکە دا هەلدبن.',
        },
        {
          icon: Smartphone,
          title: '٤. جیاوازیا Android و iPhone',
          body: 'ل سەر مۆبایلێن Android ب گەڕۆکا Chrome، هەم فلاشا کامیرایێ (LED) و هەم شاشە دگەل ئێک هەلدبن. ل سەر iPhone ژ بەر یاسایا Apple، شاشە ب تەمامی ب ڕەنگێ سور و سپی یێ فول ڕۆناهی دبیت.',
        },
      ]
    : [
        {
          icon: Sun,
          title: '1. Turn brightness to 100%',
          body: 'Web browsers cannot override the phone hardware slider, so slide your brightness up all the way before the show starts.',
        },
        {
          icon: Flashlight,
          title: '2. Tap Enable flash & wake lock',
          body: 'This keeps your screen from dimming while waiting and asks for camera permission so supported phones can drive the rear LED torch.',
        },
        {
          icon: Clock,
          title: '3. Wait for the exact synchronized second',
          body: 'Every device aligns its clock with the live server. When the countdown hits zero or the admin presses Start, every screen fires together.',
        },
        {
          icon: Smartphone,
          title: '4. Android vs iPhone behavior',
          body: 'Android Chrome supports both rear LED camera torch and full-screen red/white light. iOS Safari does not expose web torch APIs, so it automatically switches to maximum-brightness full-screen red and white.',
        },
      ];

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white text-balance">
        {isKu ? 'چەوانییا کارکرنێ و ئامۆژگاری' : 'How it works'}
      </h1>
      <p className="mt-3 text-sm sm:text-base text-[#9AA0AC] max-w-2xl leading-relaxed">
        {isKu
          ? 'ئەڤ ساییتە هەم بۆ مۆبایل و هەم بۆ کۆمپیوتەرێ هاتییە دیزاینکرن دا د هەمان چرکە دا ڕۆناهیێ ل هەمو ئامیرێن ئۆنلاین هەلکەت.'
          : 'Designed for crowds, celebrations, and events so every phone in the room lights up on the exact same second.'}
      </p>

      <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-5">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <article
              key={step.title}
              className="bg-[#12141A] rounded-3xl border border-white/[0.08] p-6"
            >
              <div className="w-10 h-10 rounded-xl bg-[#EF233C]/15 border border-[#EF233C]/25 flex items-center justify-center mb-4">
                <Icon className="w-5 h-5 text-[#FF5A6E]" />
              </div>
              <h2 className="text-base font-bold text-white">{step.title}</h2>
              <p className="mt-2 text-sm text-[#9AA0AC] leading-relaxed">{step.body}</p>
            </article>
          );
        })}
      </div>
    </div>
  );
}

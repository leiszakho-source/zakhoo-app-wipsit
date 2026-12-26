import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Share2, X } from 'lucide-react';
import type { Locale } from '../lib/i18n.ts';

interface ShareQrModalProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
}

export function ShareQrModal({ open, onClose, locale }: ShareQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const isKu = locale === 'ku';

  useEffect(() => {
    if (!open || !shareUrl) return;
    let cancelled = false;
    void QRCode.toDataURL(shareUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#090A0D',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, shareUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'ڕۆناهیا لایڤ — Ronahiya Live',
          text: isKu
            ? 'وەرە دگەل مە پێکڤە فلاشا مۆبایلێ و ڕۆناهیا سور و سپی هەلکە!'
            : 'Join the synchronized mobile flashlight and screen light show!',
          url: shareUrl,
        });
      } catch {
        // User cancelled
      }
    } else {
      await handleCopy();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isKu ? 'پارڤەکرنا لینکی و QR' : 'Share QR code'}
    >
      <div
        className="w-full max-w-sm bg-[#12141A] border border-white/[0.1] rounded-3xl p-6 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-bold text-white">
            {isKu ? 'بانگهێشتکرنا بەژداربوویان' : 'Invite the crowd'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isKu ? 'گرتن' : 'Close'}
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/10 text-[#9AA0AC] hover:text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-[#9AA0AC] leading-relaxed mb-5">
          {isKu
            ? 'ڤێ QR کۆدێ نیشا هەڤالان بدە دا ب کامیرایا مۆبایلا خۆ سکان بکەن و ڕاستەوخۆ بەژدار بن.'
            : 'Show this QR code so everyone can scan with their phone camera and join instantly.'}
        </p>

        <div className="bg-white rounded-2xl p-4 inline-flex items-center justify-center mx-auto">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="QR code to join Ronahiya Live"
              className="w-52 h-52 object-contain"
            />
          ) : (
            <div className="w-52 h-52 bg-neutral-100 rounded-lg animate-pulse" />
          )}
        </div>

        <div
          className="mt-4 px-3 py-2 rounded-xl bg-[#090A0D] border border-white/[0.08] text-[11px] font-mono-tabular text-[#D5D8DF] truncate"
          dir="ltr"
        >
          {shareUrl}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[46px] px-4 rounded-xl bg-[#191C24] hover:bg-[#232732] border border-white/[0.08] text-xs font-semibold text-white flex items-center justify-center gap-1.5"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                <span>{isKu ? 'هاتە کۆپیکرن' : 'Copied'}</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>{isKu ? 'کۆپیکرنا لینکی' : 'Copy link'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleNativeShare}
            className="min-h-[46px] px-4 rounded-xl bg-[#EF233C] hover:bg-[#FF3049] text-xs font-semibold text-white flex items-center justify-center gap-1.5"
          >
            <Share2 className="w-4 h-4" />
            <span>{isKu ? 'پارڤەکرن' : 'Share'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

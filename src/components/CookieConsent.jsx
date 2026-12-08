import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

const CONSENT_COOKIE = 'novalink_cookie_consent_v2';
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

const readConsent = () => document.cookie
  .split('; ')
  .find((entry) => entry.startsWith(`${CONSENT_COOKIE}=`))
  ?.split('=')[1] || '';

const saveConsent = (value) => {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${CONSENT_COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax${secure}`;
};

export const CookieConsent = () => {
  const [visible, setVisible] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    setVisible(!readConsent());

    const openPreferences = () => {
      setShowDetails(true);
      setVisible(true);
    };

    window.addEventListener('novalink:open-cookie-preferences', openPreferences);
    return () => window.removeEventListener('novalink:open-cookie-preferences', openPreferences);
  }, []);

  const choose = (preference) => {
    saveConsent(preference);
    setVisible(false);
    setShowDetails(false);
  };

  if (!visible) return null;

  return (
    <aside className="cookie-consent-banner fixed inset-x-0 bottom-0 z-[60]" role="region" aria-label="Cookie preferences">
      <div className="cookie-consent-main flex flex-col gap-4 px-5 py-4 sm:px-7 lg:flex-row lg:items-center lg:gap-7">
        <p className="min-w-0 flex-1 text-sm leading-6">
          NovaLink uses essential cookies to keep you signed in and remember your cookie choice.{' '}
          <button type="button" className="cookie-consent-link" onClick={() => setShowDetails((open) => !open)} aria-expanded={showDetails} aria-controls="cookie-consent-details">Cookie Details</button>
        </p>
        <div className="cookie-consent-actions flex flex-wrap items-center gap-3 lg:shrink-0">
          <button type="button" className="cookie-consent-choice cookie-consent-reject" onClick={() => choose('necessary')}>Accept necessary cookies</button>
          <button type="button" className="cookie-consent-choice cookie-consent-accept" onClick={() => choose('accepted')}>Accept All Cookies</button>
        </div>
        <button type="button" onClick={() => choose('necessary')} className="cookie-consent-close absolute right-3 top-3 rounded p-2" aria-label="Close cookie notice"><X className="h-4 w-4" /></button>
      </div>
      {showDetails && <div id="cookie-consent-details" className="cookie-consent-details px-5 pb-4 sm:px-7">
        <p><strong>Essential cookies</strong> are always active for secure sign-in and to save this preference. NovaLink does not currently use optional analytics or advertising cookies.</p>
      </div>}
    </aside>
  );
};

import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import Reveal from '../components/Reveal';

const CONTENT = {
  privacy: {
    title: 'Privacy',
    intro: 'How NorthStar handles files and account information.',
    sections: [
      ['File handling', 'Uploads are processed for the requested job and inputs are not kept as permanent file storage. Temporary outputs expire and should be downloaded promptly.'],
      ['AI document tools', 'When you generate a summary, study notes or a quiz, NorthStar sends extracted PDF text to its configured AI provider. The result is available in your browser for copying or downloading.'],
      ['Account data', 'We store only account details and minimal job metadata needed to provide the service. We do not use file contents for advertising or training.'],
      ['Account deletion', 'Use Account in the profile menu to delete your account and associated activity.'],
    ],
  },
  terms: {
    title: 'Terms',
    intro: 'Plain-language rules for using NorthStar.',
    sections: [
      ['Acceptable use', 'Use NorthStar only for files you own or are authorized to process. Do not upload unlawful, malicious or confidential material you are not permitted to share.'],
      ['Processing results', 'Compression and resizing are optimized for practical use, but exact quality and size targets cannot be guaranteed. PDFs may contain signatures or complex forms that merge tools cannot preserve.'],
      ['Availability', 'NorthStar is provided as available. Download completed files before temporary job storage expires.'],
    ],
  },
  help: {
    title: 'Help & support',
    intro: 'Start with these answers for the most common file tasks.',
    sections: [
      ['Image targets', 'Targets are maximums in decimal units: 1 KB is 1,000 bytes and 1 MB is 1,000,000 bytes. The app reports the actual output.'],
      ['PDF merging', 'Add at least two PDFs, verify the order, then merge. Reorder controls move whole documents; ranges are not yet a separate merge mode.'],
      ['Account recovery', 'Use Forgot Password to receive a short-lived recovery code. Reset codes are single-use and expire.'],
    ],
  },
  'verify-email': {
    title: 'Email verification',
    intro: 'Account verification links and codes must be valid before protected processing.',
    sections: [
      ['Link or code expired', 'Return to Sign up or Account recovery and request a fresh verification flow. Expired, reused or invalid credentials are rejected.'],
      ['Need help?', 'Make sure the email address is entered exactly and check its spam folder. Do not share verification codes with anyone.'],
    ],
  },
};

export default function InfoPage({ kind }) {
  const content = CONTENT[kind] || CONTENT.help;
  useEffect(() => { document.title = `${content.title} — NorthStar`; }, [content.title]);

  return (
    <div className="page page--top studio-workspace">
      <Reveal className="page-head">
        <p className="studio-kicker"><span className="kicker-rule" /> NORTHSTAR INFORMATION</p>
        <h1 className="page-title">{content.title}</h1>
        <p className="page-sub">{content.intro}</p>
      </Reveal>
      <Reveal className="glass-panel" delay={80}>
        <div className="info-page-sections">
          {content.sections.map(([heading, text]) => (
            <section key={heading}>
              <h2>{heading}</h2>
              <p>{text}</p>
            </section>
          ))}
        </div>
        <div className="studio-actions" style={{ marginTop: 28 }}>
          <Link className="studio-primary" to="/#toolkit">Explore tools</Link>
          <Link className="studio-secondary" to="/help">Help</Link>
        </div>
      </Reveal>
    </div>
  );
}

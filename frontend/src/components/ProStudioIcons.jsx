/**
 * Distinctive, large-format SVG icons for NorthStar Pro Studio & Roadmap tools.
 * Every icon scales cleanly at 24px–28px with crisp 1.75px strokes.
 */

function ProSvg({ children, size = 24, className = '', ...rest }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconPdfCompress = (p) => (
  <ProSvg {...p}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6" />
    <path d="M12 11v6" />
    <path d="m9.5 14.5 2.5 2.5 2.5-2.5" />
    <path d="M9 10h6" />
  </ProSvg>
);

export const IconPdfSplit = (p) => (
  <ProSvg {...p}>
    <rect x="3" y="4" width="7" height="16" rx="1.5" />
    <rect x="14" y="4" width="7" height="16" rx="1.5" />
    <path d="M12 2v4M12 10v4M12 18v4" />
  </ProSvg>
);

export const IconPdfOrganize = (p) => (
  <ProSvg {...p}>
    <rect x="3" y="3" width="8" height="8" rx="1.5" />
    <rect x="13" y="3" width="8" height="8" rx="1.5" />
    <rect x="3" y="13" width="8" height="8" rx="1.5" />
    <path d="m14 17 2 2 4-4" />
  </ProSvg>
);

export const IconPdfRotate = (p) => (
  <ProSvg {...p}>
    <path d="M21 12a9 9 0 1 1-3.2-6.9" />
    <path d="M21 3v5h-5" />
    <rect x="8.5" y="8.5" width="7" height="7" rx="1" />
  </ProSvg>
);

export const IconPdfExtract = (p) => (
  <ProSvg {...p}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6" />
    <path d="M12 18v-6" />
    <path d="m9.5 14.5 2.5-2.5 2.5 2.5" />
  </ProSvg>
);

export const IconBulkImage = (p) => (
  <ProSvg {...p}>
    <rect x="3" y="7" width="13" height="13" rx="2" />
    <path d="M7 7V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2" />
    <circle cx="8" cy="12" r="1.2" fill="currentColor" />
    <path d="m16 17-3.5-3.5L8 18" />
  </ProSvg>
);

export const IconAdvancedImage = (p) => (
  <ProSvg {...p}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="3.5" />
    <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
  </ProSvg>
);

export const IconPriorityBolt = (p) => (
  <ProSvg {...p}>
    <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />
  </ProSvg>
);

export const IconPdfProtect = (p) => (
  <ProSvg {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    <circle cx="12" cy="16" r="1.2" fill="currentColor" />
  </ProSvg>
);

export const IconPdfUnlock = (p) => (
  <ProSvg {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 7.6-1.7" />
    <circle cx="12" cy="16" r="1.2" fill="currentColor" />
  </ProSvg>
);

export const IconOcrScan = (p) => (
  <ProSvg {...p}>
    <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
    <path d="M7 9h10M7 12h7M7 15h9" />
  </ProSvg>
);

export const IconPdfToWord = (p) => (
  <ProSvg {...p}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6" />
    <path d="m8 13 1.5 5 2-4 2 4L15 13" />
  </ProSvg>
);

export const IconPdfToExcel = (p) => (
  <ProSvg {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 10h18M3 15h18M9 4v16M15 4v16" />
  </ProSvg>
);

export const IconAiSpark = (p) => (
  <ProSvg {...p}>
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
    <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
  </ProSvg>
);

export const IconAiNotes = (p) => (
  <ProSvg {...p}>
    <path d="M4 6h16M4 12h10M4 18h7" />
    <path d="M18 14l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1 1-2.2z" />
  </ProSvg>
);

export const IconAiMcq = (p) => (
  <ProSvg {...p}>
    <circle cx="6" cy="7" r="1.5" />
    <path d="M10 7h10" />
    <circle cx="6" cy="12" r="1.5" fill="currentColor" />
    <path d="M10 12h10" />
    <circle cx="6" cy="17" r="1.5" />
    <path d="M10 17h10" />
  </ProSvg>
);

export function getProFeatureIcon(key) {
  switch (key) {
    case 'pdf_compress_pro': return IconPdfCompress;
    case 'pdf_split': return IconPdfSplit;
    case 'pdf_organize': return IconPdfOrganize;
    case 'pdf_rotate': return IconPdfRotate;
    case 'pdf_extract': return IconPdfExtract;
    case 'bulk_image_compression': return IconBulkImage;
    case 'advanced_image_optimization': return IconAdvancedImage;
    case 'priority_processing': return IconPriorityBolt;
    case 'pdf_protect': return IconPdfProtect;
    case 'pdf_unlock': return IconPdfUnlock;
    case 'ocr': return IconOcrScan;
    case 'pdf_to_word': return IconPdfToWord;
    case 'pdf_to_excel': return IconPdfToExcel;
    case 'ai_notes': return IconAiNotes;
    case 'ai_mcq_generator': return IconAiMcq;
    default: return IconAiSpark;
  }
}

import { Check, FileImage } from './icons';

export default function FileStack() {
  return (
    <div className="file-stage" role="img" aria-label="An example project folder containing field notes and an Alpine photograph">
      <span className="registration reg-a" /><span className="registration reg-b" />
      <span className="registration reg-c" /><span className="registration reg-d" />
      <div className="file-composition" aria-hidden="true">
        <div className="folder-back"><span>PROJECT FILES</span></div>
        <div className="sample-document">
          <span className="doc-rule" /><small>FIELD JOURNAL</small><strong>Field notes.</strong>
          <i /><i /><i /><b>PDF</b>
        </div>
        <div className="photo-print">
          <img src="/alpine-field.webp" alt="" width="340" height="205" fetchPriority="high" />
          <div><span><FileImage size={14} /> alpine-study.jpg</span><small>JPG</small></div>
        </div>
        <div className="stack-chip"><span><Check size={16} /></span> Ready to download</div>
      </div>
    </div>
  );
}

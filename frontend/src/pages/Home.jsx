import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Reveal from '../components/Reveal';
import {
  ArrowRight, Check, ChevronDown, Download, FileImage, FileText,
  Layers, Lock, Minus, Plus, Scan, ShieldCheck, Sliders, Star,
  Upload, Zap,
} from '../components/icons';

const pdfTools = [
  {
    name: 'Merge PDFs',
    detail: 'Bring documents together in the order you choose. Preview page counts, rearrange files, then download one PDF.',
    href: '/pdf-merge',
    icon: Layers,
    tag: 'PDF',
    className: 'tool-pdf',
  },
];

const imageTools = [
  {
    name: 'Compress images',
    detail: 'Tune image quality and output format to make files easier to share.',
    href: '/image-compress',
    icon: FileImage,
    tag: 'QUALITY CONTROLS',
    className: 'tool-compress',
  },
  {
    name: 'Resize to a target size',
    detail: 'Set a KB or MB limit, or choose maximum dimensions for your image.',
    href: '/image-resize?target=100kb',
    icon: Scan,
    tag: 'KB · MB · PIXELS',
    className: 'tool-resize',
  },
  {
    name: 'Convert image formats',
    detail: 'Convert between JPEG, PNG and WebP while adjusting quality.',
    href: '/image-compress?format=webp',
    icon: Sliders,
    tag: 'JPEG · PNG · WEBP',
    className: 'tool-convert',
  },
];

const faqs = [
  ['Which tools are available right now?', 'NorthStar currently supports PDF merging, image compression, image resizing and conversion between JPEG, PNG and WebP.'],
  ['Do I need an account to process files?', 'You can explore the tools without an account. Sign in and verify your email before running a processing job.'],
  ['Can I change the order of my PDFs?', 'Yes. Arrange the files in the merger before starting, and the final PDF follows the order shown in your workspace.'],
  ['Will compression preserve every detail?', 'Image compression can reduce quality, especially at lower settings or tight size limits. Use the quality controls and compare the actual result before downloading.'],
  ['Are my uploads stored?', 'Files are processed in memory and are not saved as permanent uploads. Your dashboard keeps processing activity and usage totals, not uploaded file contents.'],
  ['Can I download my files later?', 'Results are offered as direct downloads and are not kept for later retrieval. Save the finished file to your device before leaving the workspace.'],
];

const steps = [
  [Upload, 'Upload your files', 'Choose images or PDFs from your device and add them to the right workspace.'],
  [Sliders, 'Customize your settings', 'Set image quality, output format, dimensions, or the order of your PDFs.'],
  [Download, 'Download your results', 'Review the actual result and save it directly to your device.'],
];

function ProductPreview() {
  return (
    <div className="hero-preview" aria-label="NorthStar PDF and image workspace preview">
      <div className="preview-window">
        <aside className="preview-sidebar">
          <div className="preview-mark"><img src="/compass-128.png" alt="" width="24" height="24" /><span>NORTHSTAR</span></div>
          <Link className="preview-side-active" to="/pdf-merge"><Layers size={15} /> PDF tools</Link>
          <Link to="/image-compress"><FileImage size={15} /> Image tools</Link>
          <span><Lock size={15} /> In-memory processing</span>
          <div className="preview-sidebar-foot"><span className="preview-avatar">N</span><span>Your workspace<small>Tools ready to use</small></span></div>
        </aside>
        <div className="preview-workspace">
          <div className="preview-topline"><span>Workspace <b>/</b> PDF merge</span><span className="preview-secure"><Lock size={12} /> Private session</span></div>
          <div className="preview-heading">
            <div><span className="preview-eyebrow">PDF TOOL</span><h2>Merge your files</h2><p>Arrange, combine, and download.</p></div>
            <span className="preview-tool-icon"><Layers size={21} /></span>
          </div>
          <Link className="preview-drop" to="/pdf-merge">
            <span className="preview-upload-icon"><Upload size={19} /></span>
            <span><b>Open the PDF merger</b><small>Choose PDFs from your device</small></span>
            <span className="preview-add">Open tool <ArrowRight size={13} /></span>
          </Link>
          <div className="preview-file-list">
            <Link className="preview-file" to="/pdf-merge"><span className="preview-file-icon pdf-icon"><FileText size={16} /></span><span>Merge PDF documents<small>Select and arrange your PDFs</small></span><ArrowRight className="file-handle" size={15} /></Link>
            <Link className="preview-file" to="/image-compress"><span className="preview-file-icon image-icon"><FileImage size={16} /></span><span>Compress or resize images<small>Choose quality, size and format</small></span><ArrowRight className="file-handle" size={15} /></Link>
          </div>
          <div className="preview-bottom"><span><Check size={14} /> Files processed temporarily</span><Link className="preview-merge" to="/pdf-merge">Open merger <ArrowRight size={14} /></Link></div>
        </div>
      </div>
      <span className="preview-float preview-float--image"><FileImage size={17} /> IMAGE</span>
      <span className="preview-float preview-float--pdf"><FileText size={17} /> PDF</span>
    </div>
  );
}

function ToolCard({ tool, index }) {
  const Icon = tool.icon;

  const handlePointerMove = (event) => {
    if (event.pointerType === 'touch' || window.matchMedia('(pointer: coarse), (prefers-reduced-motion: reduce)').matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;
    event.currentTarget.style.setProperty('--pointer-x', `${x * 100}%`);
    event.currentTarget.style.setProperty('--pointer-y', `${y * 100}%`);
    event.currentTarget.style.setProperty('--tilt-x', `${(0.5 - y) * 3}deg`);
    event.currentTarget.style.setProperty('--tilt-y', `${(x - 0.5) * 4}deg`);
  };

  const resetPointer = (event) => {
    event.currentTarget.style.setProperty('--tilt-x', '0deg');
    event.currentTarget.style.setProperty('--tilt-y', '0deg');
  };

  return (
    <Reveal
      as="article"
      className={`studio-tool premium-tool ${tool.className}`}
      delay={index * 80}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetPointer}
    >
      <div className="premium-tool-top"><span className="tool-icon"><Icon size={23} strokeWidth={1.8} /></span><span className="tool-tag">{tool.tag}</span></div>
      <h3><Link to={tool.href}>{tool.name}</Link></h3>
      <p>{tool.detail}</p>
      <Link className="tool-launch" to={tool.href}>Open tool <ArrowRight size={15} /></Link>
    </Reveal>
  );
}

function SecurityIllustration() {
  return (
    <div className="security-art" aria-hidden="true">
      <span className="security-orbit security-orbit-one"><FileText size={21} /></span>
      <span className="security-orbit security-orbit-two"><FileImage size={20} /></span>
      <span className="security-orbit security-orbit-three"><Lock size={18} /></span>
      <span className="security-shield"><ShieldCheck size={72} strokeWidth={1.35} /></span>
    </div>
  );
}

export default function Home() {
  const [target, setTarget] = useState('100kb');
  const [openFaq, setOpenFaq] = useState(0);
  const heroRef = useRef(null);
  const pointerFrame = useRef(0);
  const pointerPosition = useRef({ x: 0, y: 0 });

  useEffect(() => {
    document.title = 'NorthStar — Your files. Made simple.';
    return () => cancelAnimationFrame(pointerFrame.current);
  }, []);

  const moveHeroPointer = (event) => {
    if (event.pointerType === 'touch' || window.matchMedia('(pointer: coarse), (prefers-reduced-motion: reduce)').matches) return;
    const bounds = heroRef.current?.getBoundingClientRect();
    if (!bounds) return;
    pointerPosition.current = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    if (pointerFrame.current) return;
    pointerFrame.current = requestAnimationFrame(() => {
      heroRef.current?.style.setProperty('--cursor-x', `${pointerPosition.current.x}px`);
      heroRef.current?.style.setProperty('--cursor-y', `${pointerPosition.current.y}px`);
      pointerFrame.current = 0;
    });
  };

  const trackSectionPointer = (event) => {
    if (event.pointerType === 'touch' || window.matchMedia('(pointer: coarse), (prefers-reduced-motion: reduce)').matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    event.currentTarget.style.setProperty('--cursor-x', `${(x / bounds.width) * 100}%`);
    event.currentTarget.style.setProperty('--cursor-y', `${(y / bounds.height) * 100}%`);
    event.currentTarget.style.setProperty('--shift-x', `${((x / bounds.width) - .5) * 12}px`);
    event.currentTarget.style.setProperty('--shift-y', `${((y / bounds.height) - .5) * 12}px`);
  };

  return (
    <div className="studio-home brutal-home">
      <section ref={heroRef} className="studio-hero brutal-hero" onPointerMove={moveHeroPointer}>
        <div className="hero-pointer-star" aria-hidden="true"><Star size={31} /></div>
        <div className="studio-width hero-layout">
          <div className="hero-copy">
            <p className="studio-kicker"><span className="kicker-rule" /> YOUR DIGITAL FILE WORKSPACE</p>
            <h1><span>YOUR FILES.</span><span>MADE <em>SIMPLE.</em></span></h1>
            <p className="studio-intro">Compress, convert, merge and resize your files. Everything you need, in one powerful workspace.</p>
            <div className="studio-actions">
              <Link className="studio-primary magnetic-action" to="/#pdf-tools">Explore all tools <ArrowRight size={17} /></Link>
              <Link className="studio-secondary magnetic-action" to="/signup">Get started <ArrowRight size={17} /></Link>
            </div>
          </div>
          <ProductPreview />
        </div>
        <span className="hero-star hero-star-one" aria-hidden="true">✦</span>
        <span className="hero-star hero-star-two" aria-hidden="true">✳</span>
      </section>

      <section id="pdf-tools" className="brutal-section pdf-section" onPointerMove={trackSectionPointer}>
        <div className="studio-width">
          <div className="brutal-section-head">
            <div><p className="studio-kicker"><span className="kicker-rule" /> 01 / PDF WORKSPACE</p><h2>POWERFUL.<br />PDF TOOLS.</h2><p className="section-lead">Manage your documents without the complexity.</p></div>
            <a className="round-down" href="#image-tools" aria-label="Scroll to image tools"><ChevronDown size={20} /></a>
          </div>
          <div className="pdf-feature-grid">
            {pdfTools.map((tool, index) => <ToolCard key={tool.name} tool={tool} index={index} />)}
            <Reveal className="pdf-workflow-card">
              <span className="tool-tag">A CLEANER DOCUMENT WORKFLOW</span>
              <h3>Arrange.<br />Combine.<br /><span>Done.</span></h3>
              <div className="merge-illustration" aria-hidden="true"><FileText className="merge-page merge-page-one" size={58} /><FileText className="merge-page merge-page-two" size={58} /><ArrowRight size={22} /><Layers size={43} /></div>
              <p>Reorder PDFs before merging, then download the combined document.</p>
            </Reveal>
          </div>
          <p className="section-footnote">NorthStar currently supports PDF merging. Other PDF actions are not listed until their processing APIs are available.</p>
        </div>
      </section>

      <section id="image-tools" className="brutal-section image-section" onPointerMove={trackSectionPointer}>
        <div className="studio-width">
          <div className="brutal-section-head image-section-head">
            <div><p className="studio-kicker"><span className="kicker-rule" /> 02 / IMAGE WORKSPACE</p><h2>MAKE EVERY<br />PIXEL COUNT.</h2><p className="section-lead">Fine-tune quality, dimensions and format for your next destination.</p></div>
            <label className="target-select target-select-premium"><span>Quick resize target</span>
              <select value={target} onChange={(event) => setTarget(event.target.value)} aria-label="Quick resize target">
                {['20kb','50kb','100kb','200kb','500kb','1mb','2mb','5mb'].map((size) => <option key={size} value={size}>{size.replace(/(kb|mb)/, ' $1').toUpperCase()}</option>)}
              </select><ChevronDown size={13} />
            </label>
          </div>
          <div className="studio-tool-grid image-tool-grid">
            {imageTools.map((tool, index) => (
              <ToolCard
                key={tool.name}
                tool={tool.name === 'Resize to a target size' ? { ...tool, href: `/image-resize?target=${target}` } : tool}
                index={index}
              />
            ))}
          </div>
          <div className="image-section-foot">
            <span><Check size={15} /> Compare real results in the image workspace</span>
            <span><Lock size={15} /> Original files stay unchanged</span>
          </div>
          <p className="quality-note">Tight file-size limits can reduce image quality. Review your result before downloading.</p>
        </div>
      </section>

      <section id="about" className="brutal-section feature-section" onPointerMove={trackSectionPointer}>
        <div className="studio-width">
          <div className="feature-heading"><p className="studio-kicker"><span className="kicker-rule" /> 03 / MADE FOR YOUR FLOW</p><h2>LESS FRICTION.<br /><span>MORE FOCUS.</span></h2></div>
          <div className="feature-grid">
            <Reveal className="feature-card feature-card-large"><span className="feature-number">01</span><span className="feature-icon"><Sliders size={21} /></span><span className="tool-tag">YOUR SETTINGS, YOUR CALL</span><h3>Useful control.<br />No clutter.</h3><p>Choose image quality, formats, dimensions and file-size limits with clear controls.</p><div className="feature-bars" aria-hidden="true"><span /><span /><span /><span /></div></Reveal>
            <Reveal className="feature-card" delay={80}><span className="feature-number">02</span><span className="feature-icon"><Download size={21} /></span><span className="tool-tag">DIRECT DOWNLOADS</span><h3>Ready when you are.</h3><p>Save your output to your device when processing finishes.</p></Reveal>
            <Reveal className="feature-card" delay={160}><span className="feature-number">03</span><span className="feature-icon"><Zap size={21} /></span><span className="tool-tag">A SIMPLE WORKSPACE</span><h3>Find your next step.</h3><p>PDF and image tasks are grouped into one clear, easy-to-navigate place.</p></Reveal>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="brutal-section how-section" onPointerMove={trackSectionPointer}>
        <div className="studio-width premium-how">
          <div className="how-title"><p className="studio-kicker"><span className="kicker-rule" /> 04 / HOW IT WORKS</p><h2>THREE STEPS.<br />BACK TO YOU.</h2><p className="section-lead">Simple tools, clear choices, files ready to save.</p></div>
          <ol className="timeline">
            {steps.map(([Icon, title, detail], index) => <Reveal as="li" key={title} delay={index * 90}><span className="step-count">0{index + 1}</span><span className="step-icon"><Icon size={20} /></span><div><h3>{title}</h3><p>{detail}</p></div></Reveal>)}
          </ol>
        </div>
      </section>

      <section id="security" className="brutal-section security-section" onPointerMove={trackSectionPointer}>
        <div className="studio-width security-layout">
          <div className="security-copy"><p className="studio-kicker"><span className="kicker-rule" /> 05 / SECURITY &amp; PRIVACY</p><h2>YOUR FILES.<br /><span>STILL YOURS.</span></h2><p className="section-lead">Uploads are handled in memory, and the app does not keep permanent copies of your processed files. Your dashboard stores usage activity, not file contents.</p><Link className="text-arrow" to="/privacy">Read our privacy details <ArrowRight size={16} /></Link></div>
          <SecurityIllustration />
        </div>
      </section>

      <section id="faq" className="brutal-section faq-section" onPointerMove={trackSectionPointer}><div className="studio-width faq-layout">
        <div><p className="studio-kicker"><span className="kicker-rule" /> 06 / FAQ</p><h2>GOOD<br />QUESTIONS.</h2><p className="section-lead">Straight answers about the tools and your files.</p></div>
        <div>{faqs.map(([question, answer], index) => {
          const open = openFaq === index;
          return <Reveal as="div" variant="fade-in" className={`faq-item${open ? ' open' : ''}`} key={question}>
            <h3><button type="button" className="faq-q" aria-expanded={open} aria-controls={`answer-${index}`} onClick={() => setOpenFaq(open ? -1 : index)}>{question}<span className="faq-toggle">{open ? <Minus size={16} /> : <Plus size={16} />}</span></button></h3>
            <div className="faq-a" id={`answer-${index}`} aria-hidden={!open} inert={!open}><div><p>{answer}</p></div></div>
          </Reveal>;
        })}</div>
      </div></section>

      <section className="final-cta" onPointerMove={trackSectionPointer}>
        <div className="studio-width final-cta-inner">
          <span className="cta-shape cta-shape-one" aria-hidden="true" />
          <span className="cta-shape cta-shape-two" aria-hidden="true" />
          <p className="studio-kicker"><span className="kicker-rule" /> YOUR NEXT FILE STARTS HERE</p>
          <h2>MAKE IT<br /><span>HAPPEN.</span></h2>
          <div className="final-cta-actions"><Link className="cta-black-button" to="/signup">Get started <ArrowRight size={17} /></Link><Link className="cta-text-link" to="/#pdf-tools">Explore tools <ArrowRight size={16} /></Link></div>
        </div>
      </section>
    </div>
  );
}

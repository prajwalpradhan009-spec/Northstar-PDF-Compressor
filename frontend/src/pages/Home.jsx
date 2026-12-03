import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import FileAssembly, { NorthStarMark } from '../components/FileAssembly';
import { observeOnce } from '../lib/visibility';
import { Archive, ArrowDown, ArrowRight, FileText, Layers, Lock, Minus, Plus, Scan, ShieldCheck, Sliders } from '../components/icons';

const faqs = [
  ['Which tools can I use?', 'Merge and reorder PDFs, compress and resize images, or convert between JPEG, PNG, WebP and AVIF.'],
  ['When do I need to sign in?', 'You can preview your files and explore settings before signing in. Processing and downloads use a verified account.'],
  ['Can I choose the order of my PDFs?', 'Yes. Move each document into position in the merger. The resulting PDF follows your chosen order.'],
  ['Will my image keep its resolution?', 'Original dimensions are preserved by default. You can set new dimensions or explicitly allow resizing to meet a target.'],
  ['How do temporary downloads work?', 'Image outputs are available to your account for a limited time. Save your downloads before they expire or the service restarts.'],
  ['What if my target size is too small?', 'NorthStar shows the closest result it reached with your settings. Compare the output, choose a different format or allow resizing.'],
];

function Headline({ lines, hero = false }) {
  const Tag = hero ? 'h1' : 'h2';
  return <Tag className="display-type">{lines.map((line, i) => <span className="line-mask" key={line}><span>{hero ? line.split(' ').map((word, j) => <span key={word}>{j > 0 && ' '}<span className="hero-word" style={{'--beat': i * 2 + j}}>{word}{i === 1 && j === 1 && <b>.</b>}</span></span>) : line}</span></span>)}</Tag>;
}

function Chapter({ id, className, children, overlap, 'data-surface': surface }) {
  return <section id={id} className="home-chapter" data-overlap={overlap || undefined} data-surface={surface}>
    <div className="chapter-stage"><div className={className}>{children}</div></div>
  </section>;
}

function Action({ to, children, secondary = false }) {
  return <Link className={'ed-action' + (secondary ? ' secondary' : '')} to={to}><span className="action-face">{children}<ArrowRight size={18}/></span></Link>;
}

function ImageStudy() {
  const [split, setSplit] = useState(52);
  return <figure className="image-study">
    <div className="study-picture" style={{'--split': split + '%'}}>
      <img src="/alpine-comparison.webp" width="780" height="520" loading="lazy" alt="Compressed alpine landscape"/>
      <img className="study-original" src="/alpine-field.webp" width="780" height="520" loading="lazy" alt="Original alpine landscape"/>
      <span className="study-divider" aria-hidden="true"><b>↔</b></span>
      <input type="range" min="0" max="100" value={split} onChange={e=>setSplit(Number(e.target.value))} aria-label="Original image reveal" aria-valuetext={split + '% original'}/>
    </div>
    <figcaption><span>Original · 75,188 B</span><span>WebP · 18,450 B</span></figcaption>
  </figure>;
}

function ResizeStudy() {
  const [width, setWidth] = useState(624);
  return <figure className="resize-study">
    <div className="resize-board"><div className="resize-frame" style={{width: (width / 780 * 88) + '%'}}>
      <div className="resize-crop"><img loading="lazy" width="780" height="520" src="/alpine-field.webp" alt="Alpine landscape resize preview"/></div>
      <i/><i/><i/><i/>
    </div></div>
    <figcaption><label htmlFor="resize-study">Preview width</label><output htmlFor="resize-study">{width} × {Math.round(width*2/3)} px</output></figcaption>
    <input id="resize-study" type="range" min="240" max="780" step="3" value={width} onChange={e=>setWidth(Number(e.target.value))}/>
  </figure>;
}

function DocumentStack() {
  return <div className="document-stack" aria-label="Three documents arranged in merge order">
    {['01','02','03'].map((n,i)=><div key={n} className="sheet-plane">
      <div className={'stack-sheet sheet-'+i}><div><FileText size={24}/><span>PDF / {n}</span></div><b>{n}</b><hr/><hr/></div>
    </div>)}
  </div>;
}

export default function Home() {
  const root = useRef(null);
  const [openFaq, setOpenFaq] = useState(0);
  const [target, setTarget] = useState('100kb');
  useEffect(() => {
    document.title = 'NorthStar — Your files. Made simple.';
    if (navigator.connection?.saveData) return;
    const home = root.current;
    const motion = matchMedia('(prefers-reduced-motion: no-preference)');
    const desktop = matchMedia('(min-width: 901px) and (min-height: 540px) and (hover: hover) and (pointer: fine) and (any-pointer: fine)');
    let generation = 0;
    let stopDesktop;
    let cancelEntrances = [];
    function configure() {
      const current = ++generation;
      stopDesktop?.();
      stopDesktop = undefined;
      cancelEntrances.forEach(cancel => cancel());
      cancelEntrances = [];
      if (!motion.matches) return;
      for (const section of home.querySelectorAll('.ed-section')) {
        if (!section.classList.contains('entered')) {
          cancelEntrances.push(observeOnce(section, () => section.classList.add('entered')));
        }
      }
      if (desktop.matches && navigator.maxTouchPoints === 0) {
        import('../lib/homeMotion').then(({ animateHome }) => {
          if (generation === current) stopDesktop = animateHome(home);
        }).catch(() => { /* Native layout remains usable if the optional chunk fails. */ });
      }
    }
    configure();
    desktop.addEventListener('change', configure);
    motion.addEventListener('change', configure);
    return () => {
      generation++;
      desktop.removeEventListener('change', configure);
      motion.removeEventListener('change', configure);
      cancelEntrances.forEach(cancel => cancel());
      stopDesktop?.();
    };
  }, []);

  return <div className="editorial-home" ref={root}>
    <Chapter overlap className="ed-hero" data-surface="white">
      <div className="hero-spread">
        <div className="hero-words">
          <p className="ed-label"><NorthStarMark/> File processing studio</p>
          <Headline hero lines={['YOUR FILES.', 'MADE SIMPLE']}/>
          <p className="ed-lead">A precise toolkit for everyday files. Merge documents, compress images, and resize with control over every pixel.</p>
          <div className="ed-actions"><Action to="/#pdf-tools">Explore tools</Action><Action secondary to="/image-compress">Compress an image</Action></div>
        </div>
        <div className="assembly-figure"><FileAssembly/></div>
      </div>
      <div className="hero-baseline"><Link to="/#pdf-tools"><ArrowDown size={15}/> Scroll to explore</Link><span>PDF <i/> JPG <i/> PNG <i/> WEBP <i/> AVIF</span></div>
    </Chapter>

    <Chapter id="pdf-tools" className="ed-section ed-pdf" data-surface="navy">
      <div className="ed-copy"><p className="ed-label"><Layers/> Document workspace</p><Headline lines={['POWERFUL.','PDF TOOLS.']}/><p className="ed-lead">Bring a collection of documents into one PDF, in the order you choose.</p></div>
      <Link className="pdf-tool-card" to="/pdf-merge"><span aria-hidden="true" className="card-spotlight"/><div className="card-top"><div className="pdf-folios" aria-hidden="true"><i/><i/><i><FileText/></i></div><span className="ed-label">PDF → PDF</span></div><div><h3>Merge PDFs</h3><p>Inspect page counts, arrange your files and download a single document.</p></div><span className="card-open">Open merger <ArrowRight/></span></Link>
    </Chapter>

    <Chapter id="image-tools" className="ed-section" data-surface="mist">
      <div className="ed-copy"><p className="ed-label"><Sliders/> Image compressor</p><Headline lines={['Less size.', 'More clarity.']}/><p className="ed-lead">Slide across a real WebP encode. Choose your own quality, compare the detail and see the exact bytes saved.</p><div className="ed-actions"><Action to="/image-compress">Compress images</Action><Link className="ed-text-link" to="/image-compress?format=webp">Convert a format</Link></div></div>
      <ImageStudy/>
    </Chapter>

    <Chapter id="image-resizer" className="ed-section" data-surface="sage">
      <div className="ed-copy"><p className="ed-label"><Scan/> Image resizer</p><Headline lines={['Any size.', 'Every pixel.']}/><p className="ed-lead">Set pixel dimensions or choose a file-size target. Keep the original proportions with aspect-ratio locking.</p>
      <div className="ed-actions"><label className="target-field">Size target<select value={target} onChange={e=>setTarget(e.target.value)}>{['20kb','50kb','100kb','200kb','500kb','1mb','2mb','5mb'].map(t=><option key={t} value={t}>{t.replace(/(kb|mb)/,' $1').toUpperCase()}</option>)}</select></label><Action to={'/image-resize?target='+target}>Resize an image</Action></div></div><ResizeStudy/>
    </Chapter>

    <Chapter overlap id="pdf-merger" className="ed-section merger-showcase" data-surface="yellow">
      <div className="ed-copy"><p className="ed-label"><FileText/> PDF merger</p><Headline lines={['MANY FILES.','ONE DOCUMENT.']}/><p className="ed-lead">Stack reports, forms and supporting pages into a single file. Each document keeps its place.</p><Action to="/pdf-merge">Arrange documents</Action></div><DocumentStack/>
    </Chapter>

    <Chapter id="about" className="ed-section feature-showcase" data-surface="sand">
      <div><p className="ed-label"><NorthStarMark/> Workspace features</p><Headline lines={['Less friction.', 'More focus.']}/></div>
      <div className="feature-list">{[[Sliders,'Fine-grained controls','Choose quality, format, dimensions and target size.'],[Scan,'Side-by-side inspection','Zoom into your original and the actual encoded output.'],[Archive,'One download or a batch','Name your files and save them individually or together in a ZIP.']].map(([Icon,title,detail],i)=><article key={title}><span aria-hidden="true" className="card-spotlight"/><span className="ed-label">0{i+1}</span><Icon/><div><h3>{title}</h3><p>{detail}</p></div></article>)}</div>
    </Chapter>

    <Chapter id="security" className="ed-section" data-surface="white">
      <div><p className="ed-label"><ShieldCheck/> Technology & privacy</p><Headline lines={['INSIDE THE','ENGINE.']}/><p className="ed-lead">Temporary outputs belong to your verified account. Download them while your session and files are available.</p><Link className="ed-text-link" to="/privacy">Read the privacy details</Link></div>
      <div className="engine-list">{[[Scan,'Sharp','Image transforms and format conversion'],[Sliders,'MozJPEG','JPEG encoding and detail control'],[Lock,'Oxipng','Lossless PNG optimization']].map(([Icon,name,detail])=><div key={name}><Icon/><h3>{name}</h3><p>{detail}</p></div>)}</div>
    </Chapter>

    <Chapter id="faq" className="ed-section faq-showcase" data-surface="silver"><div><p className="ed-label">Help & support</p><Headline lines={['GOOD','QUESTIONS.']}/></div><div>{faqs.map(([q,a],i)=>{
      const open=openFaq===i;
      return <div key={q} className={'faq-item'+(open?' open':'')}><h3><button className="faq-q" aria-expanded={open} aria-controls={'answer-'+i} onClick={()=>setOpenFaq(open?-1:i)}>{q}{open?<Minus/>:<Plus/>}</button></h3><div className="faq-a" id={'answer-'+i} aria-hidden={!open} inert={!open}><div><p>{a}</p></div></div></div>;
    })}</div></Chapter>
    <Chapter className="ed-section ed-cta" data-surface="orange"><div><Headline lines={["LET'S MAKE",'IT HAPPEN.']}/><div className="ed-actions"><Action to="/#pdf-tools">Explore tools</Action><Link className="ed-text-link" to="/signup">Create an account</Link></div></div><ArrowRight className="cta-arrow" aria-hidden="true"/></Chapter>
  </div>;
}

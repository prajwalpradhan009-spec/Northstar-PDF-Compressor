import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import FileStack from '../components/FileStack';
import { ChevronDown, Download, FileImage, Layers, LayoutDashboard, Minus, Plus, Scan, Sliders, Upload } from '../components/icons';

const tools = [
  { name: 'Merge PDFs', kind: 'PDF', style: 'merge', href: '/pdf-merge', icon: Layers, description: 'Arrange your documents and combine them into a single PDF.' },
  { name: 'Compress images', kind: 'Image', style: 'compress', href: '/image-compress', icon: FileImage, description: 'Make images lighter for sharing, with control over quality and format.' },
  { name: 'Resize images', kind: 'Image', style: 'resize', href: '/image-resize', icon: Scan, description: 'Fit an upload limit or scale images down to the dimensions you need.' },
];

const faqs = [
  ['Which files can I use?', 'Add PDF documents to the merger. For image compression and resizing, choose JPEG, PNG or WebP files.'],
  ['Do I need an account?', 'You can browse tools and pick a resize target here. Sign in or create an account to upload files and run a job.'],
  ['Can I change the order of my PDFs?', 'Yes. Drag the documents into position or use the up and down buttons. The merged file follows the order shown.'],
  ['Will resizing change my original image?', 'Your original stays on your device. NorthStar creates a separate download and keeps the aspect ratio when reducing the dimensions.'],
  ['Where do my files go?', 'The server processes uploads in memory. Download your finished files before leaving the workspace. Your dashboard records activity such as file counts and sizes.'],
];

export default function Home() {
  const [filter, setFilter] = useState('All tools');
  const [target, setTarget] = useState('100kb');
  const [openFaq, setOpenFaq] = useState(0);
  useEffect(() => { document.title = 'NorthStar — PDF & Image Tools'; }, []);

  return (
    <div className="studio-home">
      <section className="studio-hero studio-width">
        <div className="hero-copy">
          <p className="studio-kicker"><span className="kicker-rule" /> PDF &amp; IMAGE WORKSPACE</p>
          <h1>Big files.<br /><em>Small effort.</em></h1>
          <p className="studio-intro">Merge PDFs, compress photos, and resize images to fit. Your everyday file tools, in one place.</p>
          <div className="studio-actions">
            <Link className="studio-primary" to="/#toolkit"><LayoutDashboard size={17} /> Explore tools</Link>
            <Link className="studio-secondary" to="/#how-it-works">How it works</Link>
          </div>
        </div>
        <FileStack />
      </section>

      <section id="toolkit" className="studio-toolkit">
        <div className="studio-width">
          <div className="toolkit-header">
            <div><p className="studio-kicker"><span className="kicker-rule" /> THE TOOLKIT</p><h2>Choose your tool.</h2></div>
            <div className="tool-filters" aria-label="Filter tools" role="group">
              {['All tools', 'Image', 'PDF'].map((item) => (
                <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item === 'Image' ? 'Images' : item}</button>
              ))}
            </div>
          </div>
          <div className="studio-tool-grid">
            {tools.filter((tool) => filter === 'All tools' || tool.kind === filter).map(({ name, style, href, icon: Icon, description }) => (
              <article className={'studio-tool ' + style} key={name}>
                <span className="tool-icon"><Icon strokeWidth={1.7} size={26} /></span>
                <h3><Link to={style === 'resize' ? href + '?target=' + target : href}>{name}</Link></h3>
                <p>{description}</p>
                <div className="tool-card-foot">
                  <Link className="tool-launch" to={style === 'resize' ? href + '?target=' + target : href} aria-label={'Open ' + name}>Open tool</Link>
                  {style === 'resize' ? (
                    <label className="target-select"><span className="sr-only">Resize target</span>
                      <select value={target} onChange={(event) => setTarget(event.target.value)}>
                        {['20kb','50kb','100kb','200kb','500kb','1mb','2mb','5mb'].map((size) => <option key={size} value={size}>{size.replace(/(kb|mb)/, ' $1').toUpperCase()}</option>)}
                      </select><ChevronDown size={12} />
                    </label>
                  ) : <span className="format-tag">{style === 'merge' ? 'PDF' : 'JPG / PNG / WEBP'}</span>}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="studio-how studio-width">
        <div className="how-title"><p className="studio-kicker"><span className="kicker-rule" /> HOW IT WORKS</p><h2>From upload<br />to download.</h2></div>
        <ol>
          {[[Upload, 'Choose your files', 'Open a tool and sign in. Drop in your documents or images.'], [Sliders, 'Make adjustments', 'Reorder PDFs or set the image quality, dimensions and size limit.'], [Download, 'Save your result', 'Download the merged document, individual images or a batch ZIP.']].map(([Icon, title, detail]) => <li key={title}><span><Icon size={20} /></span><div><h3>{title}</h3><p>{detail}</p></div></li>)}
        </ol>
      </section>

      <section id="faq" className="studio-faq"><div className="studio-width faq-layout">
        <div><p className="studio-kicker"><span className="kicker-rule" /> HELP</p><h2>Common questions.</h2></div>
        <div>{faqs.map(([q, a], index) => {
          const open = openFaq === index;
          return <div className={'faq-item' + (open ? ' open' : '')} key={q}>
            <h3><button type="button" className="faq-q" aria-expanded={open} aria-controls={'answer-' + index} onClick={() => setOpenFaq(open ? -1 : index)}>{q}{open ? <Minus size={17} /> : <Plus size={17} />}</button></h3>
            <div className="faq-a" id={'answer-' + index} hidden={!open}><div><p>{a}</p></div></div>
          </div>;
        })}</div>
      </div></section>
    </div>
  );
}

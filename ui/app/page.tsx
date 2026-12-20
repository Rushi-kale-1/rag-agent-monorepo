import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, Database, FileText, Orbit } from "lucide-react";
import Brand from "@/components/Brand";
import Starfield from "@/components/landing/Starfield";
import styles from "@/components/landing/landing.module.css";

const steps = [
  { number: "01", icon: Orbit, title: "Create your agent", text: "Give your agent a name, a purpose, and a model to work with." },
  { number: "02", icon: FileText, title: "Bring your knowledge", text: "Upload the documents that hold the context your agent needs." },
  { number: "03", icon: Database, title: "Keep everything in orbit", text: "Manage your agents and their files together in one workspace." },
];

export default function Home() {
  return <main className={styles.page}>
    <section className={styles.hero}>
      <Starfield />
      <div className={styles.glow} aria-hidden="true" />
      <nav className={styles.nav} aria-label="Main navigation">
        <Brand dark />
        <div className={styles.navLinks}><a href="#how-it-works">How it works</a><a href="#workspace">Your workspace</a></div>
        <Link href="/login" className={styles.navButton}>Get started <ArrowUpRight size={15} /></Link>
      </nav>
      <div className={styles.heroContent}>
        <div className={styles.eyebrow}><span /> YOUR KNOWLEDGE, IN ORBIT</div>
        <h1>Give your knowledge<br /><em>space to think.</em></h1>
        <p>A home for your documents and the agents you build around them. Bring your knowledge together, and make room for what’s next.</p>
        <div className={styles.actions}><Link href="/login" className={styles.primary}>Enter your workspace <ArrowRight size={17} /></Link><a href="#how-it-works" className={styles.secondary}>Explore how it works <ArrowDown size={15} /></a></div>
      </div>
      <div className={styles.planetWrap} aria-hidden="true"><div className={styles.orbitOne}/><div className={styles.orbitTwo}/><div className={styles.planet}/><div className={styles.planetGlow}/><span className={styles.orbitLabel}>A UNIVERSE OF POSSIBILITY</span></div>
      <div className={styles.heroBottom}><span>BUILT FOR CURIOUS MINDS</span><span>SCROLL TO EXPLORE <ArrowDown size={13}/></span><span>01 / 03</span></div>
    </section>
    <section id="how-it-works" className={styles.stepsSection}>
      <div className={styles.sectionHeading}><div><div className={styles.sectionLabel}><span /> THE WORKFLOW</div><h2>A little order for<br/><em>your universe.</em></h2></div><p>From scattered files to a space that feels a little more connected. Start with three simple steps.</p></div>
      <div className={styles.steps}>{steps.map(({number, icon: Icon, title, text}) => <article className={styles.step} key={number}><div className={styles.stepTop}><span>{number} /</span><Icon size={22} strokeWidth={1.3}/></div><h3>{title}</h3><p>{text}</p></article>)}</div>
    </section>
    <section id="workspace" className={styles.cta}><div className={styles.sectionLabel}><span /> READY WHEN YOU ARE</div><h2>Make space for<br/><em>better ideas.</em></h2><p>Your next agent starts here.</p><Link href="/login" className={styles.primary}>Get started <ArrowRight size={17}/></Link></section>
    <footer className={styles.footer}><Brand dark /><span>A LITTLE MORE SPACE FOR YOUR IDEAS.</span><span>MADE FOR EXPLORATION ✳</span></footer>
  </main>;
}

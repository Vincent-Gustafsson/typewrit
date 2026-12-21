<script lang="ts">
  import Doc from '../../Doc.svelte';
  import { legal } from '../../lib/legal';
</script>

<Doc title="Terms of Service" path="/terms" description="The rules for using typewrit, the online editor for LaTeX, Typst and Markdown: your work stays yours, play fair, and a free service run with care.">
  <p class="lead">typewrit is a place to write reports and papers in LaTeX, Typst or Markdown, alone or with others. These terms are the rules of the road. We tried to keep them short and readable.</p>

  <h2>1. Who we are</h2>
  <p>typewrit is run by a private person in {legal.country} ("we"). You can reach us at <a href="mailto:{legal.contactEmail}">{legal.contactEmail}</a>. How we handle your data is described in the <a href="/privacy">Privacy Policy</a>.</p>

  <h2>2. Using typewrit</h2>
  <p>By creating an account or using typewrit you accept these terms. If you don't, please don't use it.</p>
  <ul>
    <li>You log in with a Google or GitHub account. One person, one account, and you're responsible for what happens under it.</li>
    <li>The name you choose is shown to the people you share projects with, so pick one they'll recognise.</li>
    <li>You need to be at least 13 to use typewrit.</li>
  </ul>

  <h2>3. Your work is yours</h2>
  <p>Everything you write and upload stays yours. We don't claim any rights to it. You give us permission to store it, process it (for example to compile your LaTeX and show you the preview) and show it to the people you choose to share it with, only so that the service works.</p>
  <ul>
    <li>When you share a project, the people you give access to can see it. Editors can change it, and the owner decides who is in and with what role. Think before you share.</li>
    <li>You promise that you have the right to what you upload and that it doesn't break the law or anyone's rights.</li>
    <li>You can download your projects (as a .zip) and all your data at any time from the app.</li>
  </ul>

  <h2>4. Play fair</h2>
  <p>Don't use typewrit to:</p>
  <ul>
    <li>break the law, or upload or share illegal, abusive or harmful material;</li>
    <li>attack or overload the service, try to get around its limits or security, or reach other people's accounts or projects;</li>
    <li>run anything other than writing and compiling documents (for example mining, or sending spam);</li>
    <li>pretend to be someone else.</li>
  </ul>
  <p>We can pause or remove an account, or a project, that breaks these rules or puts the service or other people at risk. We'll tell you why when we can.</p>

  <p>If you list a template in the library, anyone logged in can see and copy it. Only list work that is yours to share, and nothing that breaks the rules above. Others can report a template, and we can take any template out of the library without notice.</p>

  <p>To keep typewrit fair and running for everyone, there are limits. Today an account can own up to 100 projects and keep up to 500 MB of uploads and documents in the projects it owns (what collaborators upload to your project counts for you); one uploaded file can be at most 20 MB. Your usage is shown in the account menu. When you reach a limit you can't upload more or make new projects until you free some space, but you can keep writing. If the service itself runs low on space, uploads and LaTeX compiles may stop for a while. We may change the limits, and we'll tell you if they get smaller.</p>

  <h2>5. A free service, run with care but without promises</h2>
  <p>typewrit is free and run by a small team on the side. We do our best to keep it running and your work safe, but:</p>
  <ul>
    <li>it may be down, slow or change, and we may add limits (for example on storage) or stop the service. If we plan to shut it down for good, we'll announce it and give you time to download your work;</li>
    <li>things can go wrong, so <strong>keep your own copy</strong> of anything important. Download your project now and then, and always before a deadline;</li>
    <li>previews and exports are produced by third-party tools (TeX Live, Typst, markdown-it). Check your final document before you send it off.</li>
  </ul>

  <h2>6. Liability</h2>
  <p>As far as the law allows, we aren't responsible for losses caused by using typewrit or by it being unavailable, for example lost work or a missed deadline. Nothing in these terms limits liability that can't be limited by law, and your rights as a consumer stay as they are.</p>

  <h2>7. Leaving</h2>
  <p>You can delete your account at any time from the account menu. That deletes your account and the projects you own (also for people you shared them with). Projects owned by others just lose you as a member. You can also stop using typewrit without doing anything else.</p>

  <h2>8. Changes</h2>
  <p>We may update these terms, for example when typewrit gets new features. If the change matters, you'll be asked to accept the new terms the next time you log in. Using typewrit after that means you accept them.</p>

  <h2>9. The law</h2>
  <p>Swedish law applies, without taking away rights you have under mandatory consumer law where you live. If we can't sort something out together, the courts of {legal.country} are responsible, unless mandatory law says otherwise.</p>

  <h2>10. Open-source software</h2>
  <p>typewrit is built on open-source software, among others the Monaco editor, Typst, Harper and Hunspell for spell checking, and word lists for Swedish, French, German and Spanish (LGPL 3.0, MPL 2.0, GPL 3.0 and MPL 1.1). Their licences, copyright notices and links to their source code are in <a href="/licenses.txt" rel="external">licenses.txt</a>.</p>

  <h2>11. Questions</h2>
  <p>Write to <a href="mailto:{legal.contactEmail}">{legal.contactEmail}</a>. Writing reports can be fun, and so can talking to us.</p>
</Doc>

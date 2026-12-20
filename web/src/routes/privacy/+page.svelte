<script lang="ts">
  import Doc from '../../Doc.svelte';
  import { legal } from '../../lib/legal';
</script>

<Doc title="Privacy Policy" path="/privacy" description="How typewrit handles your data: what we store, why, for how long, and your rights. No ad tracking and no tracking cookies.">
  <p class="lead">We collect as little as we can to run typewrit. No ads, no tracking across other sites, and we never sell your data.</p>

  <h2>The short version</h2>
  <ul>
    <li>You log in with Google or GitHub. We get your name and email address from them, never a password.</li>
    <li>We store your projects, who they're shared with, and a few activity records so the service works and we can fix problems.</li>
    <li>Visit statistics come from our own cookie-free tool. Nothing goes to Google Analytics or other trackers.</li>
    <li>You can download all your data and delete your account yourself, in the account menu.</li>
  </ul>

  <h2>1. Who is responsible</h2>
  <p>typewrit is run by a private person in {legal.country}, who is responsible for your personal data ("we"). Contact: <a href="mailto:{legal.contactEmail}">{legal.contactEmail}</a>.</p>

  <h2>2. What we collect, and why</h2>
  <table>
    <thead><tr><th>What</th><th>Why</th><th>How long</th></tr></thead>
    <tbody>
      <tr>
        <td><strong>Account.</strong> The name you choose, your email address and your account id at Google or GitHub, from the provider when you first log in. When you accept the terms, the version and the time.</td>
        <td>To create and run your account, and to show your name to people you share with.</td>
        <td>Until you delete your account.</td>
      </tr>
      <tr>
        <td><strong>Your projects.</strong> Names, files and uploads, and who has access with which role. If you have view access and ask for edit access, the time of your request is kept with your membership, and the project's owner can see it until they answer it or you leave. Also a small picture of the first page of each project, and for Markdown projects the first lines of the text, shown on your project list. Comments on a project's text (and the replies) are stored with the project with the writer's name and the time, and everyone in the project can read them, viewers included. If you make a template link for a project, a copy of its files as they were then is kept until you turn the link off, and anyone with the link can read it. If you also list the template in the library, every logged-in person can find, read and copy it, with your name next to it if you chose that. Turn the listing or the link off and it leaves the library; copies people already made are theirs and stay.</td>
        <td>That is the service: storing, compiling and showing your work, and sharing it.</td>
        <td>Until you delete the project or your account.</td>
      </tr>
      <tr>
        <td><strong>Activity records.</strong> When you open or leave a project, when your LaTeX compiles and how long they take, which projects you were active in, a few feature events (like skipping the first-time tips) and when you were last active.</td>
        <td>To see who is online in a project, keep the service running and fast, find bugs and understand how it is used.</td>
        <td>24 months, then deleted. Totals without any personal data (for example "42 active users that day") are kept.</td>
      </tr>
      <tr>
        <td><strong>Login session.</strong> A random session id (stored only as a hash) and the token that keeps your login at our login service alive.</td>
        <td>To keep you logged in.</td>
        <td>Until you log out or it expires (at most 90 days).</td>
      </tr>
      <tr>
        <td><strong>Country statistics.</strong> From the visitor's country that our network provider adds to each request, we count active users and sign-ups per country. We don't store your IP address for this. Active users are counted with a scrambled value (a hash with a secret key) that is thrown away when the day, week or month ends, so the count can't be traced back to you afterwards.</td>
        <td>To know where typewrit is used.</td>
        <td>Counts are kept; they contain no personal data.</td>
      </tr>
      <tr>
        <td><strong>Error reports and server logs.</strong> When something breaks in your browser or on our server, a short report is sent to our own logging tool: the error message and where in our code it happened, your browser's name and version, your operating system, which page of the app you were on (as a pattern like "a project", never its address) and the version of typewrit. The server also writes log lines about requests (which kind of page, the result, how long it took) and about its own errors. Names, email addresses, project and account ids, document contents, cookies and IP addresses are not included; ids and emails that turn up inside an error message are replaced before it is stored. A new kind of error sends a short alert to the person who runs typewrit.</td>
        <td>To find and fix bugs, and to notice when the service is down or broken.</td>
        <td>30 days, then deleted.</td>
      </tr>
      <tr>
        <td><strong>Trying the editor without an account.</strong> The demo page needs no login. What you type stays in your browser. For LaTeX only, the text of your document is sent to our server to be compiled and is deleted right after; for Typst and Markdown nothing is sent. To limit use of the demo, we count requests per network address in the server's memory for up to an hour; the address is not written to our database or logs. We keep daily totals only (how many demo compiles, how many failed or were refused), without any address or document.</td>
        <td>To let you try typewrit before signing up, and to keep the demo from being overloaded or abused.</td>
        <td>The document: seconds. The address: up to an hour, in memory only. The daily totals: kept, they contain no personal data.</td>
      </tr>
      <tr>
        <td><strong>Visit statistics.</strong> Which page was opened (for example the home page, never a project address), the referring site, country, browser, operating system and device type. Collected by Umami, a self-hosted tool, without cookies and without any id for you. We respect your browser's Do Not Track setting.</td>
        <td>To see how people find typewrit and whether the landing page works.</td>
        <td>As long as the statistics are useful; they aren't linked to your account.</td>
      </tr>
    </tbody>
  </table>
  <p>We use your data because the service needs it to work (a contract with you) and for our legitimate interest in running, securing and improving it. We don't use consent for any of this, because we don't use anything that needs it. We make no decisions about you by automated means.</p>

  <h2 id="cookies">3. Cookies and local storage</h2>
  <p>We only use what typewrit needs to work, so there is no cookie banner.</p>
  <table>
    <thead><tr><th>Name</th><th>What it does</th><th>Lasts</th></tr></thead>
    <tbody>
      <tr><td><code>typewrit_session</code></td><td>Keeps you logged in. Can't be read by scripts on the page.</td><td>90 days</td></tr>
      <tr><td><code>typewrit_login</code>, <code>typewrit-just-in</code></td><td>Make the login round trip work and play the welcome animation once.</td><td>10 minutes, 1 minute</td></tr>
      <tr><td><code>typewrit-theme</code></td><td>Remembers light or dark.</td><td>1 year</td></tr>
      <tr><td><code>typewrit-member</code></td><td>Remembers that this browser has an account, so the home page opens straight away.</td><td>1 year</td></tr>
      <tr><td>Session storage in your browser (this tab only)</td><td>If you log in from the demo, it carries your demo document through the login so it can become your first project. It is removed as soon as it's used, and when you close the tab.</td><td>Until the login finishes or the tab closes</td></tr>
      <tr><td>Local storage in your browser</td><td>Editor preferences (text size, panel sizes, last open file). They never leave your device.</td><td>Until you clear them</td></tr>
    </tbody>
  </table>

  <h2>4. Who sees your data</h2>
  <ul>
    <li><strong>People you share with</strong> see your name, your cursor and which file you have open while you work together, the projects you share with them and the comments you write there.</li>
    <li><strong>Google and GitHub</strong> handle your login. They learn that you use typewrit when you log in.</li>
    <li><strong>Cloudflare</strong> delivers typewrit to your browser (traffic and encryption). It sees the requests, including your IP address, as any network provider does.</li>
    <li><strong>Our hosting.</strong> typewrit runs on servers operated by a third party who helps us host it. They can technically reach the servers but only handle the data on our behalf.</li>
    <li><strong>Other sites you load.</strong> If you put an image from another website in a Markdown document, your browser (and anyone previewing the document) fetches it from that website, which then sees the IP address. Typst packages and fonts are fetched by our server, not your browser.</li>
    <li><strong>Everyone logged in</strong> sees the templates you list in the library (its name, a picture of the first page, how often it was used and, only if you chose it, your name). A report about a template stores the template, what the reporter wrote and when, never who wrote it, and is deleted when the template leaves the library or is deleted.</li>
  </ul>
  <p>We don't sell data, we don't show ads, and we don't give your data to anyone else unless the law requires it.</p>

  <h2>5. Where your data is</h2>
  <p>Our servers are {legal.hosting}. Google, GitHub and Cloudflare may process data in other countries, including outside the EU/EEA. They rely on safeguards such as the EU–US Data Privacy Framework or standard contractual clauses.</p>

  <h2>6. Your rights</h2>
  <p>You decide over your data. Most of this you can do yourself:</p>
  <ul>
    <li><strong>See and take your data:</strong> account menu, "Download my data" (a zip with your account, activity, the comments you wrote and every project).</li>
    <li><strong>Delete everything:</strong> account menu, "Delete my account". It removes your account, your login at our login service, the projects you own and the comments you wrote in other people's projects.</li>
    <li><strong>Correct:</strong> your name can't be changed in the app yet; write to us and we'll change it. Your email comes from Google or GitHub.</li>
    <li><strong>Object or restrict</strong> how we use your data, or ask us anything: <a href="mailto:{legal.contactEmail}">{legal.contactEmail}</a>.</li>
  </ul>
  <p>If you think we handle your data wrongly, you can complain to the data protection authority, in {legal.country} {legal.authority}, or the one in your own country.</p>

  <h2>7. Security</h2>
  <p>Traffic is encrypted, your login can't be read by scripts on the page, and only members of a project can open it. No service is perfectly safe, though, and we can't promise it. If something happens that affects your data, we'll tell you and the authorities as the law requires.</p>

  <h2>8. Changes</h2>
  <p>If we change this policy in a way that matters, we'll say so in the app. The date at the top shows the latest version.</p>
</Doc>

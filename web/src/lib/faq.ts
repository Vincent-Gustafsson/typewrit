// The /faq page and its structured data both come from this list, so they always say the same
export const faq: { q: string; a: string }[] = [
  {
    q: 'What is typewrit?',
    a: 'typewrit is an online editor for reports and papers. You write LaTeX, Typst or Markdown in your browser, see the result next to it as you type, and can write it together with your co-authors.'
  },
  {
    q: 'Is typewrit free?',
    a: 'Yes. typewrit is free to use, has no ads and there is nothing to install. You log in with your Google or GitHub account, so there is no password to make up.'
  },
  {
    q: 'Which formats can I write in?',
    a: 'LaTeX, Typst and Markdown. You choose the format when you create a project. Each one has the same editor, file tree and toolbar, so you can pick what each report needs.'
  },
  {
    q: 'How does LaTeX work in typewrit?',
    a: 'LaTeX is compiled on our server with a full TeX Live installation, using pdfLaTeX, XeLaTeX or LuaLaTeX as you choose, with BibTeX for references. The PDF preview updates a moment after you stop typing, and an error points at its line.'
  },
  {
    q: 'Does typewrit support Typst?',
    a: 'Yes. Typst compiles right in your browser, so the preview is quick, and packages from the Typst Universe (@preview) work too. You can download the result as a PDF.'
  },
  {
    q: 'What does the Markdown preview look like?',
    a: 'Markdown projects show a rendered page next to your text, with math (KaTeX), footnotes, task lists, tables and code blocks, and the preview scrolls along with the editor. There is no PDF export for Markdown yet.'
  },
  {
    q: 'Can I write with other people?',
    a: 'Yes. Invite co-authors with a link. They join as viewers, and you make the ones you want editors. You see each other\'s cursors and changes live, and who is in the project right now.'
  },
  {
    q: 'Is typewrit an alternative to Overleaf?',
    a: 'If you know Overleaf, typewrit will feel familiar: source on the left, the document on the right, and sharing with co-authors. It also supports Typst and Markdown. It is a smaller and newer project, so it does not do everything Overleaf does yet.'
  },
  {
    q: 'Can I move my Overleaf project to typewrit?',
    a: 'Yes. In Overleaf choose Menu, then Download, then Source, to get a .zip. In typewrit choose New project, then Import a .zip instead, or just drop the .zip on the home page. Your files come across and typewrit picks the main file for you. You can also drop a .zip or a whole folder onto the file tree of an open project to add it there.'
  },
  {
    q: 'Can I download my work?',
    a: 'Yes. You can download the PDF of a LaTeX or Typst project, the whole project as a .zip (sources and uploaded images), and all of your data at any time from the account menu.'
  },
  {
    q: 'Who can see my projects?',
    a: 'Only you and the people you share a project with. How your data is handled is described in the Privacy Policy.'
  }
];

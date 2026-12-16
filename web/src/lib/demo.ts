// The guest demo (/try): short starting documents per type, no figure and no bibliography (a guest can't upload files)
import type { Project, ProjectType } from './api';

const latex = String.raw`\documentclass{article}
\usepackage[utf8]{inputenc}
\usepackage{amsmath}

\title{Lab 2: Step response}
\author{Your name}
\date{\today}

\begin{document}
\maketitle

% Welcome! This is a small demo report to play with.
% The preview on the right follows as you type: try changing the title above.
% Lines starting with % are comments, they don't show up in the document.

\section{Introduction}
Writing reports can be fun. This report looks at how a first-order system responds to a step input.

\section{Theory}
A first-order system with time constant $\tau$ responds to a unit step as
\begin{equation}
  y(t) = 1 - e^{-t/\tau}
  \label{eq:step}
\end{equation}
After one time constant, Equation~\ref{eq:step} gives $y(\tau) \approx 0.63$.
% The toolbar's math and symbol buttons help with formulas.

\section{Results}
\begin{tabular}{rr}
  \hline
  Time (s) & Output \\
  \hline
  0 & 0.00 \\
  1 & 0.63 \\
  2 & 0.86 \\
  3 & 0.95 \\
  \hline
\end{tabular}

\section{Conclusion}
\begin{itemize}
  \item The output reaches 63\,\% of its final value after one time constant.
  \item The numbers agree with Equation~\ref{eq:step}.
\end{itemize}

\end{document}
`;

const typst = String.raw`#set document(title: "Lab 2: Step response")
#set page(numbering: "1")
#set heading(numbering: "1.")
#set math.equation(numbering: "(1)")

#align(center)[
  #text(17pt)[*Lab 2: Step response*] \
  Your name
]

// Welcome! This is a small demo report to play with.
// The preview on the right follows as you type: try changing the title above.
// Lines starting with // are comments, they don't show up in the document.

= Introduction
Writing reports can be fun. This report looks at how a first-order system responds to a step input.

= Theory
A first-order system with time constant $tau$ responds to a unit step as
$ y(t) = 1 - e^(-t \/ tau) $ <step>
After one time constant, @step gives $y(tau) approx 0.63$.
// The toolbar's math and symbol buttons help with formulas.

= Results
#table(
  columns: 2,
  align: (left, right),
  stroke: none,
  table.hline(),
  table.header[*Time (s)*][*Output*],
  table.hline(stroke: 0.5pt),
  [0], [0.00],
  [1], [0.63],
  [2], [0.86],
  [3], [0.95],
  table.hline(),
)

= Conclusion
- The output reaches 63 % of its final value after one time constant.
- The numbers agree with @step.
`;

const markdown = String.raw`# Lab 2: Step response

Your name

Welcome! This is a small demo report to play with. The preview on the right follows as you type: try changing the title above.

## Introduction

Writing reports can be fun. This report looks at how a first-order system responds to a step input.

## Theory

A first-order system with time constant $\tau$ responds to a unit step as

$$y(t) = 1 - e^{-t/\tau}$$

After one time constant, $y(\tau) \approx 0.63$.

## Results

| Time (s) | Output |
| --------:| ------:|
| 0 | 0.00 |
| 1 | 0.63 |
| 2 | 0.86 |
| 3 | 0.95 |

## Conclusion

- [x] The output reaches 63 % of its final value after one time constant.
- [ ] Try adding a section of your own.
`;

export const demoMain: Record<ProjectType, string> = { latex: 'main.tex', typst: 'main.typ', markdown: 'main.md' };
export const demoText: Record<ProjectType, string> = { latex, typst, markdown };
export const demoTypes: { type: ProjectType; label: string }[] = [
  { type: 'latex', label: 'LaTeX' },
  { type: 'typst', label: 'Typst' },
  { type: 'markdown', label: 'Markdown' },
];

export function demoProject(type: ProjectType): Project {
  return {
    id: 'demo', name: 'Demo', type, engine: type === 'latex' ? 'pdflatex' : null,
    mainFile: type === 'markdown' ? null : demoMain[type], thumbAt: null, excerpt: null, updatedAt: new Date().toISOString(), role: 'owner',
  };
}

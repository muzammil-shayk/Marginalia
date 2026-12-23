/**
 * Structured changelog and release notes for Marginalia.
 *
 * Used by the first-launch update modal and the Settings screen.
 * Follows the minimalist-ui and editorial guidelines: clear plain language,
 * meaningful categorized items, and zero generic boilerplate.
 */

export type ChangelogCategory = 'feature' | 'improvement' | 'fix';

export interface ChangelogItem {
  category: ChangelogCategory;
  title: string;
  description: string;
}

export interface ReleaseNote {
  version: string;
  title: string;
  date: string;
  summary: string;
  highlights: ChangelogItem[];
}

export const CURRENT_APP_VERSION = '3.0.4';

export const CHANGELOG_RELEASES: ReleaseNote[] = [
  {
    version: '3.0.4',
    title: 'Quick Strokes Stay',
    date: 'December 2026',
    summary:
      'A small update. In a PDF, a shape or text box drawn very quickly is now kept, and ends where you let go.',
    highlights: [
      {
        category: 'fix',
        title: 'Quick drawing is no longer lost',
        description:
          'In a PDF, an arrow, line, rectangle, ellipse, bracket or text box drawn very quickly on a busy computer could vanish or stop short of where you let go. It is now kept and ends where you let go, on Windows and on a Mac.'
      },
      {
        category: 'fix',
        title: 'The marking menu always opens',
        description:
          'In a text document, the menu could stay away when you selected words just as the document finished loading. It now opens every time.'
      },
      {
        category: 'fix',
        title: 'Intel Mac download',
        description: 'The version for Intel Macs now includes a picture library it was missing.'
      }
    ]
  },
  {
    version: '3.0.3',
    title: 'Move Around, Then Turn',
    date: 'December 2026',
    summary:
      'A small update. On a zoomed-in PDF, a sideways trackpad swipe now moves around the page before it turns it.',
    highlights: [
      {
        category: 'improvement',
        title: 'Swipe around a zoomed-in page',
        description:
          'In the 2-page view of a PDF, when you have zoomed in wider than the window, a sideways trackpad swipe now moves around the page, on Windows and on a Mac. Before, it turned the page.'
      },
      {
        category: 'improvement',
        title: 'Swipe again at the edge to turn',
        description:
          'When you are already at the edge, the next swipe that way turns the page. The swipe that brings you to the edge never turns it by itself. Going forward you land on the left side of the new pages, and going back on the right side. On a touchscreen, a finger does the same.'
      }
    ]
  },
  {
    version: '3.0.2',
    title: 'Every Tool on the Toolbar',
    date: 'December 2026',
    summary:
      'A small update. Tools and themes are now on the toolbar, with fixes for mark colours, swipes and page turns.',
    highlights: [
      {
        category: 'improvement',
        title: 'One button for each tool and theme',
        description:
          'Above an open book, in PDFs and in text books, every tool and every theme now has its own button in the toolbar. The “More tools” menu and the theme menu are gone.'
      },
      {
        category: 'fix',
        title: 'The colour of the theme you picked',
        description:
          'In a PDF, a mark now takes the colour of the theme you picked, whichever tool you were holding when you picked it. Before, it could get another theme’s colour.'
      },
      {
        category: 'fix',
        title: 'Swiping on a touchscreen',
        description:
          'In the 2-page view, a sideways swipe with a finger turns the page. On a zoomed-in PDF, your finger moves the page instead.'
      },
      {
        category: 'fix',
        title: 'Trackpad swipes',
        description:
          'On Windows, sideways two-finger swipes are now picked up more reliably, for turning pages and for the bookshelf. In a text book, one long swipe no longer turns two spreads.'
      },
      {
        category: 'improvement',
        title: 'A new line under the logo',
        description: 'It now reads “Personal Studio for Margins”.'
      }
    ]
  },
  {
    version: '3.0.1',
    title: 'Safer Saving of Your Marks',
    date: 'December 2026',
    summary:
      'A small update. Marginalia tries harder to save your marks, and tells you when it cannot.',
    highlights: [
      {
        category: 'fix',
        title: 'Saving when a file is busy',
        description:
          'Another program, such as antivirus or a sync tool, can hold a book’s file for a moment. Marginalia now keeps trying to save for about a second. This mostly affects Windows.'
      },
      {
        category: 'fix',
        title: 'Marks that cannot be saved yet',
        description:
          'If your marks cannot be saved when you close a book, Marginalia keeps them while it stays open, tries again, shows them when you reopen the book, and tells you. Before, they could be lost without a message.'
      },
      {
        category: 'fix',
        title: 'A question before you quit',
        description:
          'If you quit while marks still cannot be saved, Marginalia now asks: "Your latest marks are not saved. Close anyway?"'
      }
    ]
  },
  {
    version: '3.0.0',
    title: 'A Walnut Shelf, Folders and Reading Sounds',
    date: 'December 2026',
    summary:
      'Marginalia looks and feels new: a walnut bookshelf with folders, a calmer reader with paper tabs and optional sound, and black-outs that now hide words inside the app too.',
    highlights: [
      {
        category: 'feature',
        title: 'A new My Collections',
        description:
          'Your books stand in a walnut bookcase, with a new sidebar beside it. Take one down and it flies to an open page below. "Where you stopped" shows your last marked passage and takes you back to your page, with My Margins Tracker beside it.'
      },
      {
        category: 'feature',
        title: 'Folders',
        description:
          'Group your books in folders. Make one from the sidebar, then drag books onto it. Deleting a folder keeps its books.'
      },
      {
        category: 'feature',
        title: 'Sounds for reading',
        description:
          'Play rain, a fan, a stream, or white, pink or brown noise from the speaker button above an open book. It never starts by itself. The 2-page view can make a page-turn sound, which you can switch off. In Settings, Try lets you hear each version before you choose.'
      },
      {
        category: 'feature',
        title: 'Paper tabs and a new toolbar',
        description:
          'Every mark now shows as a paper tab at the page edge, in its theme colour, and the reader has a new toolbar. On PDFs you can hide the notes in the margin.'
      },
      {
        category: 'improvement',
        title: 'Collapse to marks folds like paper',
        description:
          'The unmarked text now folds away and opens again like paper, in PDFs and in text books. With reduced motion on, it changes at once.'
      },
      {
        category: 'fix',
        title: 'Blacked-out words stay hidden',
        description:
          'Words you black out on a PDF no longer show up in search, copied text, marks lists, My Margins Tracker or My Collections. Your stored file is not changed: to remove the words from a copy you share, export it and choose "Remove the hidden text too".'
      },
      {
        category: 'improvement',
        title: 'New colours and a new focus mode',
        description:
          'Neutral white pages, a black dark mode and a mustard accent take the place of cream. Focus mode is now a deep blue-green room around your page.'
      },
      {
        category: 'improvement',
        title: 'Tutorials you can watch',
        description:
          'Help now shows 21 short demos that play on screen, with a list of keyboard shortcuts you can search. Three of them sit in a stack of cards at the foot of My Collections.'
      },
      {
        category: 'improvement',
        title: 'Tidier pages',
        description:
          'Settings, My Margins Tracker, Help and Add Document have new layouts that are easier to scan.'
      }
    ]
  },
  {
    version: '2.13.0',
    title: 'Tutorial Cards That Show Every Step',
    date: 'November 2026',
    summary:
      'Every card in "Getting the most from Marginalia" now plays a real, step-by-step demo recorded in the app, and each one ends on the result.',
    highlights: [
      {
        category: 'feature',
        title: 'Step-by-step demos on every card',
        description:
          'All 62 cards, toolbar tools, features and shortcuts, now play real steps from the real app: the pointer moves, clicks, drags and types. Each step has a short caption ("2 of 4"), step dots, and a replay button. The last step ends on the finished result, such as the boxed paragraph or the saved note.'
      },
      {
        category: 'feature',
        title: 'Shortcuts, one key at a time',
        description:
          'The keyboard shortcuts card plays each of its 17 keys on its own: press the key, then watch what it does. Pick a key in the list to see just that one.'
      },
      {
        category: 'improvement',
        title: 'Reduced motion and your keyboard',
        description:
          'With reduced motion on, a card shows its final picture and a numbered list of the steps instead of moving. The shortcut keys appear as ⌘ on a Mac and Ctrl on Windows.'
      },
      {
        category: 'improvement',
        title: 'Fresh pictures, English only',
        description:
          'The pictures were recorded again from the current app, with English books only. The captions were rewritten to name each step and its result.'
      },
      {
        category: 'fix',
        title: 'The first press after dragging the deck',
        description:
          'After you drag the card deck, the first click on a card now works instead of being ignored.'
      }
    ]
  },
  {
    version: '2.12.0',
    title: 'Folding Page Turns and Scans That Read Themselves',
    date: 'November 2026',
    summary:
      'Pages now fold like paper, scanned pages are read for you as you go, Find is steadier, and Marginalia focuses on English books.',
    highlights: [
      {
        category: 'feature',
        title: 'Folding page turn',
        description:
          'In the text reader and the PDF book view, pages now fold and curl like paper, in both directions. A turn takes about half a second and starts the moment you click. The next pages are ready before the turn, so you never see a blank page. With reduced motion on, it is a quick fade. In light mode the paper has a warm shade.'
      },
      {
        category: 'fix',
        title: 'Page turns stay tidy',
        description:
          'Notes, underlines and highlights from the old page no longer show over the new page while it turns. Quick swipes or key presses turn one pair of pages at a time and never skip a pair. A second swipe during a wait turns at once.'
      },
      {
        category: 'feature',
        title: 'Scanned pages read on the spot',
        description:
          'Drag across a scanned page and it is read right then, with a small "Reading this page…" note. The black "Make text selectable" button is gone.'
      },
      {
        category: 'improvement',
        title: 'Scans read automatically',
        description:
          'Scanned pages in view, plus the one before and after, are read automatically, one at a time. The text is saved on your computer and nothing leaves it. "Read pages" reads the whole book. If you press Cancel on an automatic read, automatic reading pauses for that book until you drag on a page or press Read pages.'
      },
      {
        category: 'fix',
        title: 'Find in document',
        description:
          'Esc closes Find. In book view it no longer jumps to a neighbouring hit, and it works with collapsed strips. Scanned pages become searchable once they are read. When some pages have no text yet, Find says "N pages have no text to search yet" and offers a Read pages button. Pages that contain only unreadable symbols count as having no text.'
      },
      {
        category: 'improvement',
        title: 'English books only',
        description:
          'Marginalia now focuses on English books. Urdu and right-to-left features are removed: Urdu reading of scans, the Nastaliq font, right-to-left export, and radif and qafiya. Your existing Urdu books and their marks are kept and open as plain left-to-right text. The poem view stays for English.'
      }
    ]
  },
  {
    version: '2.11.0',
    title: 'Freehand Arrows, Focus Tools and Scanned Pages',
    date: 'November 2026',
    summary:
      'Draw arrows by hand, mark up without leaving focus mode, make scanned PDFs selectable on your computer, and read Urdu quotes in the right order.',
    highlights: [
      {
        category: 'feature',
        title: 'Freehand arrow',
        description:
          'Draw a stroke and an arrowhead is added at the end for you. The plain pen and the straight arrow stay as they were. The straight arrow\'s head now looks the same on screen and in the exported PDF. The notes panel and the Markdown export call it "Freehand arrow".'
      },
      {
        category: 'feature',
        title: 'Tools in focus mode',
        description:
          'A floating tool bar waits at the edge of the window. Move your mouse to the edge, or press T, and drag it to either side. It holds the annotation tools, so you can mark up without leaving focus mode. In a text document it carries the tools the reader has: highlight, underline, strikeout, terminology, note, undo and redo.'
      },
      {
        category: 'feature',
        title: 'Make scanned pages selectable',
        description:
          'On a scanned PDF, press "Make text selectable" on a page, or "Make whole document selectable" in the toolbar. It reads English and Urdu on your computer, only when you press it. Nothing is sent anywhere. English scans read accurately. On Urdu Nastaliq scans, highlights land on the right lines, but the recognised words and Find may be inaccurate. Inserting or deleting a page clears the read text for that document. The installer is about 6-7 MB larger.'
      },
      {
        category: 'fix',
        title: 'Urdu quotes in the right order',
        description:
          'Quotes taken from a PDF that has a real Urdu text layer used to come out reversed, with stray characters. They now read in the right order.'
      },
      {
        category: 'fix',
        title: 'Find in document',
        description:
          'Esc closes Find from anywhere. In book view the page turns to the one with the hit. In collapsed view Find lands on hits you can see. Scanned pages are searchable once they have been read.'
      },
      {
        category: 'improvement',
        title: 'Sticky notes: Enter saves',
        description:
          'Enter saves a sticky note and Shift+Enter starts a new line. There is now a visible Save button too, and the tutorial explains both. Fixed a bug where a new sticky note on a PDF did not take typing until you clicked it.'
      },
      {
        category: 'improvement',
        title: 'Tutorial pictures and new cards',
        description:
          'Every picture in the tutorial is recaptured to show its feature in a real state. There are new cards for Freehand arrow and Scanned pages, and the shortcuts card now covers Enter, Shift+Enter and T.'
      },
      {
        category: 'fix',
        title: 'Tool options in the focus palette',
        description: 'The tool options menu no longer appears off-screen after you pick a tool in the focus palette.'
      }
    ]
  },
  {
    version: '2.10.3',
    title: 'Smoother Behind the Scenes',
    date: 'November 2026',
    summary: 'A small behind-the-scenes update. Nothing changes in how the app works.',
    highlights: [
      {
        category: 'improvement',
        title: 'Less redrawing in collapse to marks',
        description:
          "Collapse to marks in a PDF now redraws slightly less when a mark's toolbar is measured again, so it runs a little smoother."
      },
      {
        category: 'improvement',
        title: 'Page sizes after switching documents',
        description: "Reading page sizes after you switch documents can no longer reuse the previous document's sizes."
      }
    ]
  },
  {
    version: '2.10.2',
    title: 'Collapse to Marks, Steadier',
    date: 'November 2026',
    summary: 'Two more fixes for collapse to marks in a PDF.',
    highlights: [
      {
        category: 'fix',
        title: 'Toolbar stays by its strip',
        description: "In a PDF collapsed to marks, a mark's toolbar now stays next to its strip when the strips change size."
      },
      {
        category: 'fix',
        title: 'Unreadable page no longer blocks collapse',
        description:
          'If one page of a PDF cannot be read, collapse to marks still opens and lands on the right place instead of getting stuck.'
      }
    ]
  },
  {
    version: '2.10.1',
    title: 'Collapse to Marks, Tidied Up',
    date: 'November 2026',
    summary: 'Fixes for collapse to marks and for Black it out on pages with no readable text.',
    highlights: [
      {
        category: 'fix',
        title: 'Strip toolbars and drags in a PDF',
        description:
          "Clicking a mark's strip now opens its toolbar next to that strip, not far away. Dragging across two strips marks only the lines you can see, not the whole hidden page."
      },
      {
        category: 'fix',
        title: 'Collapsing from a later page',
        description: 'Going into collapse from a later page of a PDF now lands on the right page.'
      },
      {
        category: 'fix',
        title: 'Find hits after closing Find',
        description:
          'In the reader, if Find hits is chosen and you close Find, the view now shows all your marks instead of folding everything shut.'
      },
      {
        category: 'fix',
        title: 'Black it out on unreadable pages',
        description: 'On a page whose text could not be read, Black it out > Words now draws a box instead of doing nothing.'
      }
    ]
  },
  {
    version: '2.10.0',
    title: 'Collapse to Marks and a Card Tutorial',
    date: 'November 2026',
    summary:
      'Fold a document shut around what you marked, learn every tool from a deck of tutorial cards on My Collections, and black out scanned pages.',
    highlights: [
      {
        category: 'feature',
        title: 'Collapse to marks',
        description:
          'Press C, or the pinch button, and the document folds shut around what you marked: every mark, one theme, terminology, notes or Find hits, with a little context around each if you like. In a PDF each marked page shows as strips around its marks. Open any fold, or read on from it.'
      },
      {
        category: 'feature',
        title: 'Tutorial cards',
        description:
          'The guide on My Collections is now a deck of cards you swipe through either way, with the next cards stacked behind. Each card shows the feature in the app and plays it: the pointer clicks the tool, then the picture zooms to what it made.'
      },
      {
        category: 'feature',
        title: 'Every toolbar tool, and every shortcut',
        description:
          'A Toolbar group has a card for each tool, from Select to the ··· menu, including all three sticky note styles and handwritten text boxes. The shortcuts card shows each key, what it does, and the effect happening on a page.'
      },
      {
        category: 'fix',
        title: 'Black it out on scanned pages',
        description:
          'On a scanned page, which has no text to select, Words now draws a box instead of doing nothing, and says so. A box dragged along a line covers the whole line, and black-outs are no longer filed under a theme.'
      }
    ]
  },
  {
    version: '2.9.2',
    title: 'Steadier Behind the Scenes',
    date: 'November 2026',
    summary: 'A small update to the checks that test the app before each release. Nothing in the app itself changes.',
    highlights: [
      {
        category: 'improvement',
        title: 'Checks no longer fail at random',
        description:
          'The automatic checks wait for the screen to be ready instead of pausing for a fixed time, so they no longer fail at random on slower machines.'
      },
      {
        category: 'improvement',
        title: 'Checks run to the end',
        description: 'The checks now keep going when one of them fails, so every result is reported.'
      }
    ]
  },
  {
    version: '2.9.1',
    title: 'Safer Files, Safer Data, Faster Start',
    date: 'November 2026',
    summary:
      'Black it out now cleans what you share and export, files you open can no longer reach the internet, deleting and moving documents is safer, and the app opens faster.',
    highlights: [
      {
        category: 'fix',
        title: 'Black it out holds in shared files',
        description:
          'Sharing a class pack from a document with blacked-out marks now sends a cleaned copy: blacked-out pages become pictures, their words are gone, and hidden quotes are removed. Markdown, JSON and commonplace exports leave out quoted text under a black-out.'
      },
      {
        category: 'fix',
        title: 'Safer files and imports',
        description:
          'Imported marks and class packs with odd colours or values are rejected. The app now sets a content security policy, so files you open cannot make it contact the internet. EPUB and DOCX files that unpack to an absurd size are refused with a clear message.'
      },
      {
        category: 'fix',
        title: 'Deleting and moving documents',
        description:
          'Deleting a document now removes every copy of it, including the older-version copy kept from the themes upgrade. Move My Documents carries the mark backups along and never overwrites a different file.'
      },
      {
        category: 'fix',
        title: 'Older versions and settings',
        description:
          'If you go back to an older version and change a mark’s theme there, the change is kept when you update again. A setting removed while the app starts stays removed.'
      },
      {
        category: 'fix',
        title: 'Sideways scroll',
        description: 'A sideways trackpad scroll is no longer swallowed while a tool is armed or text is selected.'
      },
      {
        category: 'improvement',
        title: 'Dialog notes',
        description:
          'The close buttons in two dialogs now have labels for screen readers. The black-out export dialog says the PDF’s bookmarks are left out. One wording fix: “a picture of itself”.'
      },
      {
        category: 'improvement',
        title: 'A faster start',
        description: 'The app’s starting code is about six times smaller (3.1 MB down to 0.5 MB), so it opens faster.'
      },
      {
        category: 'improvement',
        title: 'Behind the scenes',
        description: 'Large screens were reorganised into smaller parts, with more tests.'
      }
    ]
  },
  {
    version: '2.9.0',
    title: 'Several Themes, Smooth Turns, Black It Out',
    date: 'November 2026',
    summary:
      'One mark can be filed under several themes, page turns no longer lag, PDFs gain Fit page and grids that open a page, Black it out can truly remove words on export, and Send feedback opens a small dialog.',
    highlights: [
      {
        category: 'feature',
        title: 'One mark, several themes',
        description:
          'Turn on more than one theme in the selection menu, or mark the same words again under another theme: the mark is filed under each, drawn in its first theme’s colour with a small dot for every other. It counts under every theme in My Margins Tracker, search, the marks panel and exports. Your marks are kept as they were, with a copy of each document saved before its first change.'
      },
      {
        category: 'feature',
        title: 'Black it out: words, a box or freehand',
        description:
          'Black out selected words, a dragged box or a freehand stroke. When you export the PDF you can remove the hidden words from the file too, not just cover them.'
      },
      {
        category: 'feature',
        title: 'Fit page, and grids that open a page',
        description:
          'Fit page sits beside Fit width. In the four- and six-page views, click a page to open it at reading size. A two-page book opens fitted to the window.'
      },
      {
        category: 'improvement',
        title: 'Page turns without the lag',
        description:
          'Pages are kept once drawn, a turn waits for its new pages, and the old pages and their marks are gone within a moment, even on a slow computer.'
      },
      {
        category: 'improvement',
        title: 'New themes in distinct colours',
        description: 'A new theme’s colour is chosen to stand apart from every theme you already have.'
      },
      {
        category: 'improvement',
        title: 'Send feedback',
        description: 'Send feedback opens a small dialog with our email address to copy or write to.'
      },
      {
        category: 'improvement',
        title: 'A fuller guide',
        description: 'The guide on My Collections adds focus mode, terminology, Black it out, linked marks, the marks panel, import and backups, and keyboard shortcuts.'
      },
      {
        category: 'fix',
        title: 'Marks always get their theme',
        description: 'A document opened before your settings had loaded could file new marks under a theme that did not exist. They now always go under one of yours.'
      },
      {
        category: 'fix',
        title: 'Swipe only when you mean it',
        description: 'A swipe needs a clear sideways movement and never turns the page while you draw or select text.'
      }
    ]
  },
  {
    version: '2.8.1',
    title: 'A Quieter Collection',
    date: 'November 2026',
    summary: 'My Collections drops its row of counts, and Settings takes the book spines’ type.',
    highlights: [
      {
        category: 'improvement',
        title: 'No counts row on My Collections',
        description: 'The line of volumes, words, marks and themes under the heading is gone.'
      },
      {
        category: 'improvement',
        title: 'Settings in the spines’ type',
        description: 'Settings, its labels and buttons and the theme manager now use the same type as the book spines.'
      }
    ]
  },
  {
    version: '2.8.0',
    title: 'A Guide, More Pages, Cleaner Marks',
    date: 'November 2026',
    summary:
      'A picture guide on My Collections, four- and six-page PDF views, swipe to turn pages, several themes on one passage, and fixes for page turns, quotes, file names and new themes.',
    highlights: [
      {
        category: 'feature',
        title: 'Getting the most from Marginalia',
        description:
          'A guide at the foot of My Collections, grouped into Reading, Marking, Notes, Themes, Finding and Exporting, with a real screenshot of each feature. The first-launch tour links to it.'
      },
      {
        category: 'feature',
        title: 'One, two, four or six PDF pages',
        description: 'Choose how many pages are in view from the PDF toolbar. Every page stays markable.'
      },
      {
        category: 'feature',
        title: 'Swipe to turn pages',
        description: 'In the two-page view, swipe sideways with a finger, pen or trackpad, as well as using the arrows and arrow keys.'
      },
      {
        category: 'feature',
        title: 'One passage, several themes',
        description: 'The same words can be highlighted again under another theme. Words under two themes show both colours.'
      },
      {
        category: 'improvement',
        title: 'Mask blacks out a box',
        description: 'The Mask tool now drags a solid box over anything, instead of drawing freehand.'
      },
      {
        category: 'improvement',
        title: 'The spines’ type in the sidebar',
        description: 'The sidebar, its footer, the breadcrumb and the counts of marks and words now use the same type as the book spines. The paste box asks you to give your excerpt a title.'
      },
      {
        category: 'fix',
        title: 'Page turns land on finished pages',
        description: 'In a PDF’s two-page view, the previous pages’ marks no longer linger for a second or two after a turn: the pages either side are drawn ahead.'
      },
      {
        category: 'fix',
        title: 'Quotes hold only the book’s words',
        description: 'A selection started beside a line no longer puts the sidebar’s and toolbar’s labels into the quote, the marks panel, search or exports.'
      },
      {
        category: 'fix',
        title: 'Any file name opens',
        description: 'A file named with a curly apostrophe or Urdu letters no longer crashes the app when it is opened or downloaded.'
      },
      {
        category: 'fix',
        title: 'New themes stay tagged',
        description: 'A theme made while Marginalia was still loading your settings is kept, and its marks stay filed under it and in My Margins Tracker.'
      }
    ]
  },
  {
    version: '2.7.0',
    title: 'Urdu, Poetry and Motifs',
    date: 'November 2026',
    summary:
      'Right-to-left text in Nastaliq, a poetry view with sher numbers, radif and rhyme, motif tracing across your collections, an excerpt board, class packs and a way to send feedback.',
    highlights: [
      {
        category: 'feature',
        title: 'Urdu and right-to-left text',
        description:
          'Urdu, Persian, Arabic and Hebrew passages read right to left. Urdu and Persian are set in Nastaliq (or Naskh, in Settings), and PDF exports keep the script.'
      },
      {
        category: 'feature',
        title: 'Poetry view',
        description:
          'Read a text as a poem: lines kept as written, line or couplet (sher) numbers, and the radif and rhyme (qafiya) underlined. Note the metre, and add Metre, Rhyme and Radif themes to mark them yourself.'
      },
      {
        category: 'feature',
        title: 'Trace a motif',
        description:
          'Follow an image or idea across every document in My Collections, or the ones you pick. Each passage opens at its place with the words painted, and the trace saves as Markdown.'
      },
      {
        category: 'feature',
        title: 'Excerpt board',
        description:
          'Pull your marked passages onto a board, arrange them side by side, see links as lines, and jump back to any one in the text.'
      },
      {
        category: 'feature',
        title: 'Class packs',
        description:
          'Save a document with your marks as one file for students. They open it from Add Document, with no account and no internet, and see your notes signed with your name.'
      },
      {
        category: 'feature',
        title: 'Send feedback',
        description:
          'A Send feedback item in the sidebar opens an email to the Marginalia team. After a few sessions Marginalia asks once, and you can say Later or never.'
      }
    ]
  },
  {
    version: '2.6.0',
    title: 'Read in Spreads, Find Anything',
    date: 'November 2026',
    summary:
      'A two-page spread with page turns, focus mode, Find in document, richer exports, automatic backups and a theme manager.',
    highlights: [
      {
        category: 'feature',
        title: 'Two-page spread with page turns',
        description:
          'Text, EPUB and DOCX books can open as a two-page spread, and pages turn like paper.'
      },
      {
        category: 'feature',
        title: 'Focus mode',
        description:
          'Press F to hide everything but the page, and Esc to come back.'
      },
      {
        category: 'feature',
        title: 'A picture tutorial',
        description:
          'First-time users get a short picture tutorial. Reopen it any time from Settings.'
      },
      {
        category: 'feature',
        title: 'Theme manager',
        description:
          'Create, rename, recolour and delete your own highlight themes, or tap "+ New theme" while highlighting.'
      },
      {
        category: 'feature',
        title: 'Find in document',
        description:
          'Press Cmd+F (Ctrl+F on Windows) to search the whole book and jump between matches.'
      },
      {
        category: 'feature',
        title: 'Export, import and commonplace book',
        description:
          'Export your marks to Markdown or JSON, build a commonplace book (.md, .txt or copy), and import marks back in.'
      },
      {
        category: 'feature',
        title: 'Automatic backups',
        description:
          'The last 5 versions of your marks are kept automatically. Use Restore marks to go back.'
      },
      {
        category: 'feature',
        title: 'Copy quote with a reference',
        description:
          'Copy a passage with its page or line reference attached.'
      },
      {
        category: 'feature',
        title: 'Linked marks and PDF area highlight',
        description:
          'Link related marks together, and press A to highlight an area of a PDF page.'
      },
      {
        category: 'fix',
        title: 'Small fixes',
        description:
          'A round of small fixes and polish across the library and the reader.'
      }
    ]
  },
  {
    version: '2.5.0',
    title: 'Your Readings, Your Margins',
    date: 'November 2026',
    summary:
      'Clearer names for every section, reading progress on your shelf, margin notes that sit level with your excerpts, and AI that is optional and off by default.',
    highlights: [
      {
        category: 'feature',
        title: 'Renamed sections',
        description:
          'The app now speaks in your terms: My Readings, My Margins Tracker, My Collections, Custom Annotations, and Personal Studio for Margins, all stored on this device.'
      },
      {
        category: 'feature',
        title: 'Reading progress and a bookmark ribbon',
        description:
          'Each book shows "N% completed", and a gold bookmark ribbon on the desk marks where you stopped.'
      },
      {
        category: 'feature',
        title: 'Pasted excerpts keep their shape',
        description:
          'Name your pasted excerpts. Their formatting stays intact, so poems keep their lines and stanzas.'
      },
      {
        category: 'feature',
        title: 'Sticky notes level with your words',
        description:
          'A sticky note in the margin now sits level with its line and highlights the words it belongs to.'
      },
      {
        category: 'improvement',
        title: 'AI is optional and off by default',
        description:
          'AI thematic analysis and AI Synthesis are removed. The remaining AI features are optional, switched on only in Settings, and never run on their own.'
      },
      {
        category: 'improvement',
        title: 'A calmer look',
        description:
          'One handwritten heading font throughout, and muted pastel spines on the shelf.'
      },
      {
        category: 'improvement',
        title: 'Toolbars stay out of the way',
        description:
          'Toolbars no longer cover the text you are reading, and the counts shown are clearer.'
      },
      {
        category: 'fix',
        title: 'Small fixes',
        description:
          'A round of small fixes and polish across the library and the reader.'
      }
    ]
  },
  {
    version: '2.4.0',
    title: 'One Set of Tools for Every Book',
    date: 'November 2026',
    summary:
      'Text, EPUB and DOCX books now mark up with the same tools as PDFs, with shortcuts, search in your notes, stronger dark-mode highlights and faster long books.',
    highlights: [
      {
        category: 'feature',
        title: 'The PDF tools in every format',
        description:
          'Text, EPUB and DOCX books now use the PDF workspace: the selection pop-over, editing a mark, undo, the notes panel, the navigator, strikeout and terms, and inline notes. Your highlights now appear in exports too.'
      },
      {
        category: 'feature',
        title: 'Shortcuts and a pop-over that stays clear',
        description:
          'Hotkeys switch tools quickly. The pop-over opens above your selection so it does not cover the words you are marking, and on a phone it is sized to fit.'
      },
      {
        category: 'feature',
        title: 'Search and filter your notes',
        description:
          'Find a note by its words, or filter the panel by kind of mark. Filter chips wrap instead of being clipped, and the counts shown always match the marks in the book.'
      },
      {
        category: 'improvement',
        title: 'Stronger dark-mode marks',
        description:
          'Highlights are easier to see in dark mode, and selected text is readable against the dark page.'
      },
      {
        category: 'improvement',
        title: 'Touch selection',
        description:
          'Selecting text with your finger now brings up the marking tools, the same as with a mouse.'
      },
      {
        category: 'improvement',
        title: 'A calmer note editor',
        description:
          'The note editor has a Cancel button, and Escape discards your draft. Focus stays inside the editor while it is open and returns to where you were when it closes. Note cards are tighter, and exported notes are labelled "Reader Note".'
      },
      {
        category: 'improvement',
        title: 'Accessibility',
        description:
          'The marking tools can be reached and used from the keyboard, with clear labels for screen readers.'
      },
      {
        category: 'improvement',
        title: 'Faster long books',
        description:
          'Books with thousands of paragraphs respond faster when you hover and scroll.'
      }
    ]
  },
  {
    version: '2.3.2',
    title: 'Into the Book, and Safer Work',
    date: 'October 2026',
    summary:
      'Read now zooms into the book, marking text works in more places, and your files, settings and updates are better protected.',
    highlights: [
      {
        category: 'feature',
        title: 'Read zooms into the book',
        description:
          'Press Read on the desk and the view pushes in on the open book until its first page fills the window. The reader then takes over on that page. It is one smooth move; with reduced motion on, it is a fade.'
      },
      {
        category: 'fix',
        title: 'Your work is safer',
        description:
          'Inserting or deleting PDF pages can no longer damage the file or misplace marks if something crashes; the previous version is kept. Encrypted PDFs cannot be page-edited. Edits made just before you quit are saved. A damaged record recovers from its backup instead of disappearing.'
      },
      {
        category: 'fix',
        title: 'Settings and your Gemini key',
        description:
          'Moving your library now brings your themes and settings along. Changing settings can no longer erase your Gemini key, and the key stays in the app\'s back end.'
      },
      {
        category: 'improvement',
        title: 'Marking text in text, EPUB and DOCX books',
        description:
          'A selection across several paragraphs now marks all of them. Single words and short selections can be marked. Notes show when they were written. EPUB chapters keep their paragraphs on import.'
      },
      {
        category: 'improvement',
        title: 'Search and export',
        description:
          'Search finds the words inside your notes. On export, marks land in the right place on cropped PDFs, and exported notes carry their dates.'
      },
      {
        category: 'fix',
        title: 'Safer imports and updates',
        description:
          'Imported web pages can no longer reach the internet or other files on your computer. Updates go back to downloading the complete app, and each download is verified before it installs, so nothing can break mid-update.'
      }
    ]
  },
  {
    version: '2.3.1',
    title: 'A Shelf That Fits',
    date: 'October 2026',
    summary:
      'The bookshelf now matches your theme and fills your window, books open and shelve more gently, and Windows updates get smaller.',
    highlights: [
      {
        category: 'improvement',
        title: 'A shelf that matches your theme',
        description:
          'Cream in light mode; in dark mode, dark, with a warm wooden plank and a gold edge. On wide windows the books grow to fill the shelf. On phones the shelf fades at the edge to show there are more books, and snaps from book to book.'
      },
      {
        category: 'improvement',
        title: 'Opening and shelving, unhurried',
        description:
          'Each takes about a second and a half. The page scrolls along with the book, so you see it land on the desk and go back into its slot. Scroll or press a key and the auto-scroll stops.'
      },
      {
        category: 'improvement',
        title: 'A real first page for every book',
        description:
          'Text, web and EPUB books now open on the desk to their opening lines on paper, not a blank page.'
      },
      {
        category: 'improvement',
        title: 'Home and navigation',
        description:
          'Home puts your shelf first, with Knowledge Studio below it. The selected tab is a soft sage-green pill in light mode and a clear cream pill in dark mode. In dark mode the logo sits fully on its cream plate.'
      },
      {
        category: 'fix',
        title: 'Smaller fixes',
        description:
          'The gold focus ring appears only when you navigate with the keyboard, not after a mouse click. Search results start and end on whole words. The reader\'s tag strip has more room and a quieter scrollbar. The sidebar shows the full credit. The Windows update window uses the right font weight.'
      },
      {
        category: 'improvement',
        title: 'Smaller updates on Windows',
        description:
          'Future updates on Windows download only what changed, so they are smaller and faster.'
      }
    ]
  },
  {
    version: '2.3.0',
    title: 'The Bookshelf, and a Quieter Look',
    date: 'October 2026',
    summary:
      'Your library is now a shelf of books, the whole app wears one new look, and updates announce themselves.',
    highlights: [
      {
        category: 'feature',
        title: 'A bookshelf for your library',
        description:
          'Home shows your documents as book spines on a shelf. Hover a spine and it lifts, with its title written above. Click a book and it slides onto a desk below, open at its first page; Read takes it into the reader. Shelve it, or Esc, puts it back, and Previous and Next move along the shelf. Arrow keys work too. Titles always fit their spines, and a book with notes carries a gold ribbon. The list view is still there.'
      },
      {
        category: 'feature',
        title: 'Update prompts',
        description:
          'Marginalia now tells you when an update is ready, with Restart now or Later, in a window styled for Mac or Windows. Later is remembered for that version, even after a restart. Check for updates in Settings now says when you are up to date, and Version History opens these notes.'
      },
      {
        category: 'improvement',
        title: 'One look across the app',
        description:
          'Cream, ink and gold, with handwritten titles and small-caps labels, across navigation, Settings, Upload, the reader toolbar and panels, and dialogs. Light and dark themes both follow it, and the text is easier to read.'
      },
      {
        category: 'improvement',
        title: 'Motion that eases',
        description:
          'No more springy or bouncy animation. Everything now eases into place.'
      },
      {
        category: 'fix',
        title: 'Settings are saved more safely',
        description:
          'A damaged settings file no longer stops Marginalia from saving; the old copy is kept aside. And if your library moves but the new location cannot be saved, you now see an error, instead of an empty library after the next restart.'
      }
    ]
  },
  {
    version: '2.2.0',
    title: 'What Changed, and Where Things Are Kept',
    date: 'September 2026',
    summary:
      'This dialog, for one — plus the fixes behind it, all of them about the app remembering things properly across a restart.',
    highlights: [
      {
        category: 'feature',
        title: 'Release notes on first launch',
        description:
          'A short account of what changed, shown once after an update and reachable any time from Settings under About.'
      },
      {
        category: 'fix',
        title: 'The dialog stays dismissed',
        description:
          'Which version you have already seen is kept with your settings rather than in browser storage. The desktop app starts its own server on a new port each launch, and browser storage does not survive that — so a note kept there came back every single time you opened the app.'
      },
      {
        category: 'fix',
        title: 'Your themes survive an update',
        description:
          'A settings file that could not be read at startup looked exactly like a first launch, and the app wrote the default themes over your own. It now tells the two apart, waits for the file, and never writes settings it has not managed to read.'
      },
      {
        category: 'fix',
        title: 'The Windows taskbar icon is back',
        description:
          'The icon was never packaged with the app, so after an update Windows had nothing to draw. It now ships, at every size Windows asks for.'
      }
    ]
  },
  {
    version: '2.1.0',
    title: 'Knowledge Studio & Global Library Search',
    date: 'September 2026',
    summary:
      'A refined editorial experience for deep reading: introducing the Knowledge Studio dashboard, full-library search across notes and marks, in-app Gemini API configuration, and seamless background updates.',
    highlights: [
      {
        category: 'feature',
        title: 'The Knowledge Studio',
        description:
          'Transformed the library dashboard with an editorial Knowledge Studio: Thematic Atlas for discovering recurring conceptual motifs, Terminologies for the vocabulary you mark, and an AI Synthesis spotlight.'
      },
      {
        category: 'feature',
        title: 'Global Library Search',
        description:
          'Instant search across every document and mark in your personal library. Jump directly to any marked passage or theme definition with a single keystroke.'
      },
      {
        category: 'feature',
        title: 'Direct Gemini API Key Configuration',
        description:
          'Configure your custom Google Gemini API key directly inside Settings without restarting or modifying environment files. The key is stored on this computer, beside your library, and is sent to Google only when you ask for an analysis.'
      },
      {
        category: 'improvement',
        title: 'Subtle Fluid Bookshelf & Clean Covers',
        description:
          'Uncluttered book preview cards with flat, authentic typography, aligned metadata docking, and concept badge counts.'
      },
      {
        category: 'improvement',
        title: 'WASM PDF & EPUB Decoders',
        description:
          'Bundled WebAssembly decoders for JBIG2 and JPEG 2000 scanned documents, ensuring crisp page rendering across all formats.'
      },
      {
        category: 'fix',
        title: 'Data Integrity & Session Hydration',
        description:
          'Eliminated potential annotation race conditions during document switches and optimized local storage state restoration.'
      }
    ]
  },
  {
    version: '2.0.0',
    title: 'Fluid PDF Workspace & Phosphor Visuals',
    date: 'August 2026',
    summary:
      'A major reimagining of Marginalia: Apple-grade fluid gestures, tactile annotation tools, and Gemini-powered thematic motif detection.',
    highlights: [
      {
        category: 'feature',
        title: 'Tactile PDF Workspace',
        description:
          'A completely rebuilt PDF workspace featuring continuous document zoom, smooth page navigation, and responsive annotation highlights.'
      },
      {
        category: 'feature',
        title: 'Thematic Analysis',
        description:
          'Gemini reads a book on request and reports the themes running through it — the text itself, or a scanned book\'s page images. Nothing is sent anywhere until you press the button, and the copy is deleted as soon as the analysis returns.'
      },
      {
        category: 'improvement',
        title: 'Phosphor Iconography',
        description:
          'Migrated the interface to a cohesive, weighted Phosphor icon system tailored for high legibility on high-DPI displays.'
      },
      {
        category: 'fix',
        title: 'Single Instance Window Management',
        description:
          'Safeguarded document store against duplicate processes by focusing existing window on subsequent launches.'
      }
    ]
  }
];

export function getLatestRelease(): ReleaseNote {
  return CHANGELOG_RELEASES[0];
}

export function getReleaseByVersion(version: string): ReleaseNote {
  const clean = version.replace(/^v/, '');
  return CHANGELOG_RELEASES.find((r) => r.version === clean) || CHANGELOG_RELEASES[0];
}


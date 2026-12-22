/**
 * Moving the library between folders. Kept out of main.cjs so it can be tested without Electron.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/** The library's folders. The last two have a folder per book: backups/{id}/{ms}.json, ocr/{id}/{page}.json. */
const FOLDERS = ['documents', 'originals', 'backups', 'ocr'];
const PER_BOOK = ['backups', 'ocr'];
const ID = /^[a-f0-9]{32}$/;

/**
 * The names the app itself gives a book's files, and only those: a library can sit in a home folder,
 * where on a disk that ignores case `documents` is the reader's own Documents.
 * An original keeps the extension it came with (`safeExtension` in types.ts), or is a `.prev` or `.next`.
 */
const BOOK_FILES = [
  /^documents\/[a-f0-9]{32}\.json(\.(bak|legacy|pre-themes|corrupt(-\d+)?))?$/,
  /^originals\/[a-f0-9]{32}(\.[a-zA-Z0-9]{0,11})?$/,
  /^(backups|ocr)\/[a-f0-9]{32}\/\d+\.json$/
];

/** The library's own files: settings, folders and its previous version, and the kept copies of damaged ones. */
const FILES = /^(settings|folders)\.json(\.bak)?(\.(bad|corrupt)-\d+)?$/;

/** What the system drops into folders: no reason to keep an emptied one. */
const JUNK = /^(\.DS_Store|Thumbs\.db|desktop\.ini)$/i;

/** The folders a move makes, each followed by the time: copies on their way in, and what gave way to them. */
const UNFINISHED = 'marginalia-unfinished-move';
const SET_ASIDE = 'marginalia-older-copy';
const OLD_LIBRARY = 'marginalia-old-library';

const TRASH = process.platform === 'win32' ? 'the Recycle Bin' : 'the Trash';

const LINKED = 'That folder is inside your library, or linked to it. Choose a separate folder.';
const UNREACHABLE = 'A drive or folder could not be reached. Check that it is connected, then try again.';

const isLink = (file) => fs.promises.lstat(file).then((s) => s.isSymbolicLink(), () => false);

/** The names in a folder; none when it is not there. Any other failure throws: unreadable is not empty. */
async function namesIn(dir) {
  try {
    return await fs.promises.readdir(dir);
  } catch (err) {
    // A link to a drive that is not connected is there, but cannot be read.
    if ((err.code === 'ENOENT' || err.code === 'ENOTDIR') && !(await isLink(dir))) return [];
    throw err;
  }
}

/**
 * Every file of the library in `root`, as paths inside it. Records come first and settings last: a
 * move cut off while putting files in place then has a book there that shows whose settings they are.
 */
async function libraryFiles(root) {
  const files = [];
  for (const folder of FOLDERS) {
    const names = await namesIn(path.join(root, folder));
    if (!PER_BOOK.includes(folder)) files.push(...names.map((name) => `${folder}/${name}`));
    else {
      for (const id of names.filter((name) => ID.test(name))) {
        files.push(...(await namesIn(path.join(root, folder, id))).map((name) => `${folder}/${id}/${name}`));
      }
    }
  }
  const ours = files.filter((file) => BOOK_FILES.some((names) => names.test(file)));
  return [...ours, ...(await namesIn(root)).filter((name) => FILES.test(name))];
}

/** The book a file belongs to, or null. */
const bookOf = (file) => /\/([a-f0-9]{32})/.exec(file)?.[1] ?? null;

/** The books in a list of library files: each has a record in documents/. */
const booksIn = (files) => new Set(files.filter((file) => file.startsWith('documents/')).map(bookOf));

/** A fingerprint of the content. Read piece by piece: a book can be bigger than one read allows. */
async function digest(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/** What tells most saves apart without reading the file; null when it is gone. */
async function stampOf(file) {
  try {
    const { size, ino, mtimeMs } = await fs.promises.stat(file);
    return { size, key: `${size} ${ino} ${mtimeMs}` };
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

/** Some network drives and read-only files refuse to flush, which is no reason to fail a move. A failing or full disk is. */
const CANNOT_FLUSH = ['EPERM', 'EACCES', 'EINVAL', 'ENOTSUP', 'EROFS'];
async function flush(file) {
  try {
    const handle = await fs.promises.open(file, 'r+');
    await handle.sync().finally(() => handle.close());
  } catch (err) {
    if (!CANNOT_FLUSH.includes(err.code)) throw err;
  }
}

async function copyFile(source, target) {
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  await fs.promises.copyFile(source, target);
  await flush(target);
}

/** An unplugged drive reads as an empty folder. It must not pass for an empty library. */
async function checkDrive(from, device) {
  if ((await fs.promises.stat(from)).dev !== device) throw new Error(UNREACHABLE);
}

/**
 * Brings the copies in `staging` up to date with the library in `from`. `copied` has, per file, its
 * stamp in `from` and the size and digest of the copy.
 */
async function copyChanged(from, staging, copied, device) {
  const files = await libraryFiles(from);
  await checkDrive(from, device);
  const listed = new Set(files);
  for (const file of copied.keys()) if (!listed.has(file)) copied.delete(file);
  for (const file of files) {
    const [source, target] = [path.join(from, file), path.join(staging, file)];
    const before = await stampOf(source);
    if (before && copied.get(file)?.key === before.key) continue;
    copied.delete(file);
    if (before) {
      try {
        await copyFile(source, target);
      } catch (err) {
        if (await stampOf(source)) throw err;
      }
    }
    const now = await stampOf(source);
    if (!now) {
      await checkDrive(from, device); // still there, so the app deleted this file meanwhile
      continue;
    }
    const { size } = await fs.promises.stat(target);
    if (now.key === before.key && size !== now.size) throw new Error(`${path.basename(file)} could not be copied completely. Try again.`);
    copied.set(file, { key: before.key, size, digest: await digest(target) });
  }
}

const removeQuietly = (target) => fs.promises.rm(target, { recursive: true, force: true }).catch(() => {});

/** Removes `dir` when nothing but system files is in it. */
async function removeIfEmpty(dir) {
  const names = await fs.promises.readdir(dir).catch(() => null);
  if (!names?.every((name) => JUNK.test(name))) return;
  for (const name of names) await removeQuietly(path.join(dir, name));
  await fs.promises.rmdir(dir).catch(() => {});
}

/** Removes the library's folders that are empty now. Never one with other capitals: `Documents` is the reader's. */
async function removeEmptyFolders(root) {
  const names = await fs.promises.readdir(root).catch(() => []);
  for (const folder of FOLDERS.filter((name) => names.includes(name))) {
    const inside = PER_BOOK.includes(folder) ? await fs.promises.readdir(path.join(root, folder)).catch(() => []) : [];
    for (const id of inside.filter((name) => ID.test(name))) await removeIfEmpty(path.join(root, folder, id));
    await removeIfEmpty(path.join(root, folder));
  }
}

/** The path without links in it; as given when it does not exist. */
const real = (dir) => fs.promises.realpath(dir).catch(() => path.resolve(dir));

const isInside = (parent, child) => {
  const relative = path.relative(parent, child);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
};

/** Throws when files of the library in `from` would also be the ones in `to`: "removing the old copy" would remove the only one. */
async function refuseLinked(from, to) {
  const foldersIn = async (root) => {
    const folders = new Set([...FOLDERS, ...(await libraryFiles(root)).map(path.dirname)]); // with those of single books
    return Promise.all([...folders].filter((folder) => folder !== '.').map((folder) => real(path.join(root, folder))));
  };
  const [ours, theirs] = await Promise.all([from, to].map(foldersIn));
  const target = await real(to);
  if (ours.some((dir) => isInside(dir, target) || theirs.includes(dir))) throw new Error(LINKED);
}

/** The same for one folder reached through two mounts, which look unrelated: what is made in one appears in the other. */
async function refuseTwoMounts(from, to, staging) {
  const name = path.basename(staging);
  const appearsIn = (dirs) => dirs.some((dir) => fs.existsSync(path.join(from, dir, name)));
  if (appearsIn(['', ...FOLDERS])) throw new Error(LINKED);
  const ofBooks = (await libraryFiles(to)).map(path.dirname).filter((folder) => folder.includes('/'));
  for (const folder of new Set([...FOLDERS.filter((f) => fs.existsSync(path.join(to, f))), ...ofBooks])) {
    const probe = path.join(to, folder, name);
    await fs.promises.mkdir(probe);
    const linked = appearsIn([...FOLDERS, folder]);
    await fs.promises.rmdir(probe);
    if (linked) throw new Error(LINKED);
  }
}

/**
 * True when nothing in a library is, or was, part of a book. Originals, backups or books put in folders
 * without their records mean that the records are missing, not that there never were any.
 */
async function hasNoBooks(root, files) {
  if (files.some(bookOf)) return false;
  return !files.includes('folders.json') || !/"[a-f0-9]{32}"\s*:/.test(await fs.promises.readFile(path.join(root, 'folders.json'), 'utf-8'));
}

/** Book ids are random, so libraries that share a book were once one. Ones that share none are never mixed. */
function refuseOtherLibrary(ours, theirs, to) {
  const [ourBooks, theirBooks] = [booksIn(ours), booksIn(theirs)];
  if (theirBooks.size && ![...theirBooks].some((id) => ourBooks.has(id))) {
    throw new Error(
      `Another Marginalia library, with other books, is already in:\n${to}\nTwo libraries cannot be mixed. To open that one, choose ` +
        'that folder in Settings and pick “Use That Folder As It Is”: its books will be there. To move this one, choose an empty folder.'
    );
  }
}

/**
 * Takes the old library out of use once the app has switched: its files go into one folder beside
 * them, and that folder to the Trash. A save that came too late for the copy is carried over, unless
 * the app has saved the same file in the new place too. Returns what the reader must be told.
 */
async function retire({ from, to, staging, copied, trash, stamp }) {
  const old = path.join(from, `${OLD_LIBRARY}-${stamp}`);
  const notes = [];
  const unmerged = [];
  let isSure = true;
  for (const file of await libraryFiles(from)) {
    let source = path.join(from, file);
    try {
      // First out of the app's reach, then compared: no save can slip in between.
      await fs.promises.mkdir(path.dirname(path.join(old, file)), { recursive: true });
      await fs.promises.rename(source, path.join(old, file));
      source = path.join(old, file);
    } catch {
      /* in use, read-only, or linked to another drive: it stays, and the reader is told below */
    }
    try {
      const { digest: before = null, placedKey } = copied.get(file) ?? {};
      const now = await digest(source);
      const placed = path.join(to, file);
      const placedDigest = async () => ((await stampOf(placed)) ? digest(placed) : null);
      if ((await placedDigest()) === now) continue;
      if (now === before) {
        // Saved in the new place since is fine. Gone, or changed without a save, and this is the only good copy.
        const there = await stampOf(placed);
        if (!there || there.key === placedKey) isSure = false;
        continue;
      }
      const fresh = path.join(staging, file);
      await copyFile(source, fresh);
      if ((await digest(fresh)) !== now) throw new Error('copied incompletely');
      if ((await placedDigest()) !== before) unmerged.push(file);
      else {
        await fs.promises.mkdir(path.dirname(placed), { recursive: true });
        await fs.promises.rename(fresh, placed);
      }
    } catch {
      isSure = false;
    }
  }
  await removeEmptyFolders(from);

  const hasOld = () => fs.existsSync(old);
  const place = hasOld() ? old : from;
  if (unmerged.length) {
    notes.push(
      'Something was saved while your library was moving, in the old place and in the new one. Marginalia uses the new one ' +
        `and kept the other in:\n${place}\nThe files are: ${unmerged.join(', ')}. Check them before you delete them.`
    );
  }
  if (!isSure) {
    notes.push(`Marginalia could not check that changes made while it was moving all came along. Your old library is in:\n${place}\nCompare it with the new one before you delete it.`);
  }
  if (!unmerged.length && isSure && hasOld()) {
    await Promise.resolve(old).then(trash).catch(() => {});
    if (hasOld()) {
      notes.push(`Your old copies could not be put in ${TRASH}. They are in:\n${old}\nOnce you have checked that your books are all here, you can delete that folder.`);
    }
  }
  if ((await libraryFiles(from)).length) {
    notes.push(`Some files of your old library could not be taken out of:\n${from}\nCheck that your books are all here before you delete them.`);
  }
  return notes;
}

/** What the reader must be told about the files that were already in the new folder. */
function notesOnFilesThere({ older, added, setAside, unfinished, oldLibraries }) {
  const notes = [];
  if (older.length) {
    const hasBook = booksIn(older).size > 0;
    const hasSettings = older.some((file) => file.startsWith('settings.json'));
    notes.push(
      (hasBook
        ? 'Another copy of some of your books was already there. Marginalia kept the ones you were using and put the other copy in:\n' +
          `${setAside}\nCheck it before you delete it: it may hold marks these do not.`
        : `Some Marginalia files were already there. Marginalia kept yours and put the others in:\n${setAside}\nCheck them before you delete them.`) +
        (hasSettings ? ' The settings in that folder can include a saved Gemini key.' : '')
    );
  }
  if (added === 1) notes.push('1 book that was only in the new folder is now in your library too.');
  if (added > 1) notes.push(`${added} books that were only in the new folder are now in your library too.`);
  if (unfinished.length) {
    notes.push(`An earlier move that was cut off left unfinished copies in:\n${unfinished.join('\n')}\nCheck them before you delete them.`);
  }
  if (oldLibraries.length) {
    notes.push(`An earlier move left old copies from your library in:\n${oldLibraries.join('\n')}\nCheck them before you delete them: they may hold changes your library does not.`);
  }
  return notes;
}

/**
 * Moves the library from one folder to another. `switchTo` makes the app remember and open the new
 * folder; it throws when it cannot, and the move is then undone. `trash` puts a folder in the system
 * Trash. Nothing of the reader's is ever deleted here.
 *
 * Copy, switch, then clear away, rather than `fs.rename`: the two folders are very often on different
 * volumes (an external drive is one of the main reasons to move), and rename fails across devices.
 *
 *   1. Refuse, before anything is written, a folder that is part of the library or holds another one.
 *      From a library without books, only switch to the one there: nothing is copied or cleared away.
 *   2. Copy everything into a staging folder there, twice: the app can still save to the old folder
 *      meanwhile, and the second pass takes along what changed during the first.
 *   3. Rename the new files into place, and set aside other copies of the same files in one folder.
 *   4. `switchTo`. Until here the old folder is untouched and in use; an error undoes step 3.
 *   5. Carry over what was saved since the copy, and put the old library in the Trash (`retire`).
 */
async function migrateLibrary(from, to, switchTo, trash) {
  const [realFrom, realTo] = await Promise.all([from, to].map(real));
  if (realFrom === realTo) {
    await switchTo();
    return { moved: 0, notes: [] };
  }
  const { dev } = await fs.promises.stat(from);
  await refuseLinked(from, to);
  const leftBy = (names, prefix) => names.filter((name) => name.startsWith(prefix)).map((name) => path.join(to, name));
  const names = await namesIn(to);
  const unfinished = leftBy(names, UNFINISHED);
  const oldLibraries = leftBy(names, OLD_LIBRARY).filter((folder) => path.resolve(folder) !== path.resolve(from));
  for (const folder of unfinished) {
    if (isInside(await real(folder), realFrom)) {
      throw new Error('Your library is in a folder an unfinished move left there. Choose a different folder.');
    }
  }
  const [ours, alreadyThere] = [await libraryFiles(from), await libraryFiles(to)];
  await checkDrive(from, dev);
  if (booksIn(alreadyThere).size && (await hasNoBooks(from, ours))) {
    await switchTo();
    return {
      moved: 0,
      opened: true,
      notes: [
        `Nothing was moved. The empty library you were using, with its settings, is still in:\n${from}`,
        ...notesOnFilesThere({ older: [], added: 0, unfinished, oldLibraries })
      ]
    };
  }
  refuseOtherLibrary(ours, alreadyThere, to);

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const staging = path.join(to, `${UNFINISHED}-${stamp}`);
  const setAside = path.join(to, `${SET_ASIDE}-${stamp}`);
  const copied = new Map();
  const undo = [];
  /** Puts ours in the place of theirs in one step: a move cut off here must still find the book they share. */
  const replace = async (file) => {
    const [theirs, kept, aside] = [to, path.join(staging, 'replaced'), setAside].map((root) => path.join(root, file));
    await copyFile(theirs, kept);
    if ((await digest(kept)) !== (await digest(theirs))) throw new Error(`${path.basename(file)} could not be copied completely. Try again.`);
    await fs.promises.mkdir(path.dirname(aside), { recursive: true });
    await fs.promises.rename(kept, aside);
    undo.unshift(() => fs.promises.rename(aside, theirs));
    await fs.promises.rename(path.join(staging, file), theirs);
  };
  const rename = async (file, source, target) => {
    await fs.promises.mkdir(path.dirname(path.join(target, file)), { recursive: true });
    if (fs.existsSync(path.join(target, file))) {
      throw new Error(`Another program put a file called ${path.basename(file)} in the new folder. Choose an empty folder, or move that file away first.`);
    }
    await fs.promises.rename(path.join(source, file), path.join(target, file));
    undo.unshift(() => fs.promises.rename(path.join(target, file), path.join(source, file)));
  };
  const older = [];
  let moved = 0;
  let added;
  try {
    await fs.promises.mkdir(to, { recursive: true });
    await fs.promises.mkdir(staging);
    await refuseTwoMounts(from, to, staging);
    for (let pass = 0; pass < 2; pass++) await copyChanged(from, staging, copied, dev);

    const theirs = await libraryFiles(to);
    const ourBooks = booksIn([...copied.keys()]);
    const onlyTheirs = new Set([...booksIn(theirs)].filter((id) => !ourBooks.has(id)));
    added = onlyTheirs.size;
    const same = new Set();
    for (const file of theirs) {
      if (onlyTheirs.has(bookOf(file))) continue;
      const ours = copied.get(file);
      const there = await fs.promises.lstat(path.join(to, file));
      const isSame = ours && there.isFile() && there.size === ours.size && (await digest(path.join(to, file))) === ours.digest;
      if (isSame) same.add(file);
      else older.push(file);
    }
    const replaced = new Set(older);
    for (const file of copied.keys()) {
      if (same.has(file)) continue;
      if (replaced.has(file)) await replace(file);
      else await rename(file, staging, to);
      moved++;
    }
    for (const file of older) if (!copied.has(file)) await rename(file, to, setAside);
    // What each file looks like before the app can save there: see `retire`.
    for (const [file, copy] of copied) copy.placedKey = (await stampOf(path.join(to, file)))?.key;
    await switchTo();
  } catch (err) {
    for (const step of undo) await step().catch(() => {});
    await removeEmptyFolders(setAside);
    await removeIfEmpty(setAside);
    await removeQuietly(staging);
    if (!fs.existsSync(setAside)) throw err;
    throw new Error(`${inPlainWords(err)}\n\nFiles that were already in the new folder are now in:\n${setAside}`);
  }

  const notes = notesOnFilesThere({ older, added, setAside, unfinished, oldLibraries });
  try {
    notes.push(...(await retire({ from, to, staging, copied, trash, stamp })));
  } catch {
    notes.push(`Some files of your old library may still be in:\n${from}\nCheck that your books are all here before you delete them.`);
  }
  await removeQuietly(staging);
  return { moved, notes };
}

/** The message for the reader. An error without a code is one of ours, in plain words already. */
function inPlainWords(err) {
  if (['ENOSPC', 'EDQUOT'].includes(err?.code)) {
    return `There is not enough free space in the new folder. If an earlier move was cut off, a folder there called ${UNFINISHED} takes space too.`;
  }
  if (err?.code === 'EXDEV') return 'Part of the new folder is on another drive, so your library cannot be put there. Use a different folder.';
  if (['ENOTSUP', 'EOPNOTSUPP'].includes(err?.code)) return 'One of the two drives cannot do something a move needs. Use a folder on a different drive.';
  if (['EACCES', 'EPERM', 'EROFS'].includes(err?.code)) {
    return `Marginalia does not have permission to use one of the two folders${err.path ? `:\n${err.path}` : '.'}`;
  }
  if (['ENOENT', 'ENODEV', 'ENXIO', 'EIO', 'ENOTCONN', 'EHOSTDOWN', 'ETIMEDOUT', 'ESTALE'].includes(err?.code)) return UNREACHABLE;
  return String(err?.message || err);
}

/**
 * `migrateLibrary` that never throws: `{ ok: true, moved, notes }` or `{ ok: false, message }`. The
 * notes and the message are for the reader. `opened` is true when nothing moved and the library already
 * there was opened.
 */
async function tryMigrateLibrary(from, to, switchTo, trash) {
  try {
    return { ok: true, ...(await migrateLibrary(from, to, switchTo, trash)) };
  } catch (err) {
    return { ok: false, message: inPlainWords(err) };
  }
}

module.exports = { tryMigrateLibrary, TRASH };

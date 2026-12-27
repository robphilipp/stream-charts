/*
    Puts the repository's README, change history, and license into the library's package, and takes them out:

        node scripts/packageDocs.mjs add       before packing (the `prepack` script)
        node scripts/packageDocs.mjs remove    after publishing (the `postpublish` script)

    They mustn't be removed in `postpack`: after packing, npm reads the README once more, for the package's page on
    npmjs.com, and the page would have none.

    npm only keeps the first 64 KB of a README for that page, and the repository's is about twice that. So the
    package gets a shorter one, made from it: the introduction, and the sections on getting started, with links to the
    rest on GitHub.
 */
import {copyFileSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'

const PACKAGE = join(dirname(fileURLToPath(import.meta.url)), '..')
const REPOSITORY = join(PACKAGE, '..', '..')

const PAGES = 'https://github.com/robphilipp/stream-charts/blob/master/'
const IMAGES = 'https://raw.githubusercontent.com/robphilipp/stream-charts/master/'

// the sections (by the ids in their headings) that follow the introduction
const SECTIONS = ['installation', 'quick-start', 'how-it-works']
const MAX_BYTES = 64 * 1024

/**
 * @param {string} readme The repository's README
 * @param {string} id The id in the section's heading
 * @return {string} The section, with its heading, up to the next heading of the same level, or a higher one
 */
function sectionOf(readme, id) {
    const heading = readme.match(new RegExp(`^(#+) <span id="${id}">.*$`, 'm'))
    if (heading === null) throw new Error(`The README has no section with this id; id: ${id}`)
    const rest = readme.slice(heading.index + heading[0].length)
    const end = rest.search(new RegExp(`^#{1,${heading[1].length}} <span id=`, 'm'))
    return heading[0] + (end < 0 ? rest : rest.slice(0, end))
}

/**
 * @param {string} markdown Some of the repository's README
 * @return {string} The same, with its links to the README's sections, and to the repository's files, pointing to GitHub
 */
function withFullLinks(markdown) {
    return markdown
        // (the code, in blocks and in the text, stays as it is)
        .split(/(^```[\s\S]*?^```|`[^`\n]+`)/m)
        .map((part, index) => index % 2 === 1 ? part : part
            .replace(/ \[↑\]\(#content "[^"]*"\)/g, '')
            .replace(/\]\(#/g, `](${PAGES}README.md#`)
            .replace(/\]\((?!https?:|mailto:)/g, `](${PAGES}`)
            .replace(/(src|srcset)="(?!https?:)/g, `$1="${IMAGES}`))
        .join('')
}

/**
 * @param {string} readme The repository's README
 * @return {string} The package's README
 */
function packageReadmeFrom(readme) {
    const contents = sectionOf(readme, 'content')
    const introduction = readme.slice(0, readme.indexOf(contents))
    const list = contents.slice(contents.indexOf('\n')).replace(/\n---\s*$/, '\n')
    const packageReadme = withFullLinks([
        introduction,
        ...SECTIONS.map(id => sectionOf(readme, id).replace(/^### /, '## ')),
        '## the full documentation\n\nThis page is the short version. The [full README](README.md) is on GitHub, and covers:\n',
        list
    ].join('')).trimEnd() + '\n'

    const bytes = Buffer.byteLength(packageReadme)
    if (bytes > MAX_BYTES) throw new Error(`The package's README is too long for npm; bytes: ${bytes}; most: ${MAX_BYTES}`)
    return packageReadme
}

const command = process.argv[2]
if (command === 'add') {
    writeFileSync(join(PACKAGE, 'README.md'), packageReadmeFrom(readFileSync(join(REPOSITORY, 'README.md'), 'utf8')))
    for (const file of ['changes.md', 'LICENSE']) copyFileSync(join(REPOSITORY, file), join(PACKAGE, file))
} else if (command === 'remove') {
    for (const file of ['README.md', 'changes.md', 'LICENSE']) rmSync(join(PACKAGE, file), {force: true})
} else {
    throw new Error(`Usage: node scripts/packageDocs.mjs add|remove; command: ${command}`)
}

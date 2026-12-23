# Third-party notices

## LZMA decoder (`build/vendor/lzma-dec.js`)

The inline LZMA-alone decoder used by the compressed single-file release build is adapted from
`lzma-purejs` decoder modules (MIT / BSD):

- Copyright (c) 2011 Juan Mellado (js-lzma / LZMA SDK port)
- `lzma-purejs` packaging: Copyright (c) Gary Linscott, C. Scott Ananian

The decoder is inlined into the release HTML and is not loaded as an npm runtime dependency.
The build-time compressor uses the `lzma` npm package (MIT), which is a devDependency and is not
shipped inside the generated HTML.

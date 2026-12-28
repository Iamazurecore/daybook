// Everything the notes page needs from npm, bundled into site/vendor/editor.js as window.NoteKit
export { Editor, Extension, Node } from '@tiptap/core';
export { default as StarterKit } from '@tiptap/starter-kit';
export { TextStyleKit } from '@tiptap/extension-text-style';
export { default as TextAlign } from '@tiptap/extension-text-align';
export { default as Highlight } from '@tiptap/extension-highlight';
export { TaskList, TaskItem } from '@tiptap/extension-list';
export { Placeholder } from '@tiptap/extensions';
export { Slice, Fragment } from '@tiptap/pm/model';
export { getStroke } from 'perfect-freehand';
export { Plugin } from '@tiptap/pm/state';
export { Decoration, DecorationSet } from '@tiptap/pm/view';

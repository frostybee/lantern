// The build gives a style sheet to the code that imports it as its text.
declare module '*.css' {
  const text: string;
  export default text;
}

// Vite's `?inline` import of an image: its contents as a data URL string.
declare module '*.png?inline' {
	const dataUrl: string;
	export default dataUrl;
}

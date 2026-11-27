declare module 'flowchart.js' {
  interface FlowchartOptions {
    [key: string]: string | number | boolean;
  }
  interface FlowchartInstance {
    drawSVG: (element: HTMLElement | string, options?: FlowchartOptions) => void;
  }
  interface FlowchartStatic {
    parse: (source: string) => FlowchartInstance | undefined;
  }
  const flowchart: FlowchartStatic;
  export default flowchart;
}

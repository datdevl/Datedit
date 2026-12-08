type Response = {
  status: (code: number) => Response;
  json: (value: unknown) => void;
  setHeader: (name: string, value: string) => void;
};

export default function handler(_req: unknown, res: Response) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    status: 'ok',
    service: 'datedit-web',
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    features: {
      browserImport: true,
      browserTimelineExport: true,
      geminiTranscription: Boolean(process.env.GEMINI_API_KEY),
      geminiStyleAnalysis: Boolean(process.env.GEMINI_API_KEY),
    },
  });
}

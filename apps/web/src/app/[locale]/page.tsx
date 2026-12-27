import { type Locale, messages } from "../../messages";

/** The waiting page: both languages on one page, the address's own first. */
export default async function WaitingPage({
  params,
}: Readonly<PageProps<"/[locale]">>) {
  const { locale } = await params;
  const languages: Locale[] = locale === "fr" ? ["fr", "en"] : ["en", "fr"];

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-10 px-6 py-12">
      <h1 className="text-xl font-semibold">Beyond The Arc</h1>
      {languages.map((language) => {
        const { title, text } = messages[language];
        return (
          <section key={language} lang={language}>
            <h2 className="text-3xl font-semibold text-balance">{title}</h2>
            <p className="mt-3 text-lg">
              {text}{" "}
              <a className="underline" href="https://beyondthearc.app">
                beyondthearc.app
              </a>
              .
            </p>
          </section>
        );
      })}
    </main>
  );
}

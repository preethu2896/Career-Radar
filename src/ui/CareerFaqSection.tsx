import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";

const faqItems = [
  [
    "What is CareerRadar?",
    "CareerRadar helps you discover companies, explore open roles and find opportunities directly from employer sources.",
  ],
  [
    "Is CareerRadar free to use?",
    "You can browse jobs, explore companies and read job descriptions for free. Application link access is subject to your available unlocks.",
  ],
  [
    "Where do the job listings come from?",
    "CareerRadar collects opportunities from supported employer career websites and recruitment systems.",
  ],
  [
    "Can I apply directly through CareerRadar?",
    "CareerRadar connects you to the original application source. You complete your application on the employer's website or recruitment portal.",
  ],
  [
    "How is CareerRadar different from other job boards?",
    "CareerRadar focuses on company discovery and direct-source opportunities, helping you look beyond familiar employers.",
  ],
  [
    "Are all listed jobs still open?",
    "Job availability can change. Always confirm the current status on the employer's application website.",
  ],
] as const;

export function CareerFaqSection() {
  useEffect(() => {
    // The fragment target may mount after the browser resolves the initial URL.
    if (window.location.hash === "#signals" && window.scrollY === 0) {
      document
        .getElementById("signals")
        ?.scrollIntoView({ behavior: "instant" });
    }
  }, []);
  return (
    <section
      id="signals"
      className="career-faq-section"
      aria-labelledby="career-faq-title"
    >
      <div className="career-faq-intro">
        <span>Good to know</span>
        <h2 id="career-faq-title">
          A few things
          <br />
          <em>you might be wondering.</em>
        </h2>
        <p>
          Everything you need to know before exploring your next opportunity.
        </p>
      </div>
      <FaqList items={faqItems} />
    </section>
  );
}

export function FaqList({
  items,
}: {
  items: readonly (readonly [string, string])[];
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  return (
    <div className="career-faq-list">
      {items.map(([question, answer], index) => {
        const open = index === openIndex;
        const questionId = "career-faq-question-" + index;
        const answerId = "career-faq-answer-" + index;
        const Icon = open ? Minus : Plus;
        return (
          <div className="career-faq-item" key={question}>
            <h3>
              <button
                type="button"
                id={questionId}
                aria-expanded={open}
                aria-controls={answerId}
                onClick={() => setOpenIndex(open ? null : index)}
              >
                <span>{question}</span>
                <Icon aria-hidden="true" size={20} strokeWidth={1.7} />
              </button>
            </h3>
            <div
              id={answerId}
              role="region"
              aria-labelledby={questionId}
              aria-hidden={!open}
              className="career-faq-answer"
            >
              <div>
                <p>{answer}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

-- The playground (NEXT_PUBLIC_PLAYGROUND only, docs/playground/journey.md §13): a person's answers to its questions
-- (`playgroundAnswers/{uid}_{questionId}`) and the links of their cards to the questions they were written from
-- (`playgroundCardLinks/{cardId}`). Both go with the account (the registry's `rows`).

create table playground_answers (
  user_id       text not null,
  question_id   text not null,
  option_id     text,
  share_stories boolean,
  at            timestamptz,
  extra         jsonb not null default '{}',
  primary key (user_id, question_id)
);
create index playground_answers_option on playground_answers (question_id, option_id);

create table playground_card_links (
  card_id     text primary key,
  author_id   text not null,
  question_id text not null,
  option_id   text,
  at          timestamptz,
  extra       jsonb not null default '{}'
);
create index playground_card_links_author on playground_card_links (author_id);
create index playground_card_links_option on playground_card_links (question_id, option_id);

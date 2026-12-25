-- run once, after schema.sql. Deletes earlier TEST ratings and clips.
delete from comparisons;
delete from clips;
alter table clips add column voice text not null;
alter table clips drop constraint clips_prompt_id_model_key;
alter table clips add unique (prompt_id, model, voice);
alter table comparisons add column voice text not null;

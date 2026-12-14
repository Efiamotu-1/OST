-- SPOILERS: these are the Pidgin Word answers.
-- "UNSURE" = please check spelling/meaning with a fluent speaker before playing.
insert into private.words (word, meaning, example) values
('ABEGI', 'Please now / come off it.', 'Abegi, leave that matter.'),            -- UNSURE: usually "abeg"; "abegi" is a variant
('AKARA', 'Fried bean cake.', 'Morning akara and bread dey sweet die.'),
('AMALA', 'Dark swallow made from yam flour.', 'Amala with ewedu go reset your brain.'),
('AMEBO', 'A gossip; someone wey like other people matter.', 'No be amebo, I just dey ask.'),
('BELLE', 'Stomach or tummy.', 'My belle don full.'),
('BUKKA', 'Small local food spot.', 'Make we branch that bukka for corner.'),   -- UNSURE: also spelled "buka"
('CHOPS', 'Small party snacks (small chops).', 'Na the chops I follow come.'),
('COMOT', 'Leave, go out or remove.', 'Comot for road make I pass.'),
('DANFO', 'Yellow Lagos minibus.', 'Danfo driver no get change again.'),
('EGUSI', 'Melon seeds, or the soup made with them.', 'Egusi soup and pounded yam, correct!'),
('FAAJI', 'Enjoyment; having a good time.', 'This weekend na pure faaji.'),     -- UNSURE: Yoruba slang
('GARRI', 'Cassava flakes.', 'Garri and groundnut don save plenty people.'),
('GBEDU', 'Sweet, heavy music.', 'DJ, abeg drop that gbedu.'),
('GBESE', 'Debt.', 'I no wan enter gbese this month.'),                          -- UNSURE: also means "lift your leg" in dance slang
('GBOSA', 'A loud cheer or salute.', 'Three gbosa for the celebrant!'),          -- UNSURE: spelling
('KAMPE', 'Strong and doing well.', 'How body? I dey kampe.'),                   -- UNSURE: Yoruba-derived
('KPOMO', 'Cooked cow skin.', 'Put extra kpomo for my stew.'),                   -- UNSURE: also spelled "ponmo"
('OJORO', 'Cheating or foul play.', 'That penalty na ojoro.'),
('OKADA', 'Motorcycle taxi.', 'I enter okada make I no late.'),
('OSHEY', 'A hail: well done, respect!', 'Oshey! You too much.'),                -- UNSURE: spelling varies
('PIKIN', 'Child.', 'That pikin get sense well well.'),
('SHARP', 'Smart, quick or alert.', 'Shine your eye, be sharp.'),                -- UNSURE: ordinary English word too
('SHEBI', 'Right? Is it not so?', 'Shebi you talk say you go call me?'),         -- UNSURE: also "shey bi"
('SHEGE', 'Serious suffering or stress.', 'This traffic show me shege.'),
('SHOKI', 'A popular Nigerian dance.', 'E still sabi dance shoki.'),
('SOTEY', 'Until; so much that.', 'We laugh sotey belle pain us.'),              -- UNSURE: also "sote"
('TUALE', 'A salute or greeting of respect.', 'Tuale, my chairman!'),            -- UNSURE: spelling
('WETIN', 'What.', 'Wetin dey happen?'),
('YARNS', 'Talk, stories or gist.', 'Your yarns too sweet.'),
('ZANKU', 'A leg-stamping dance, also called legwork.', 'As the beat drop, everybody start zanku.')
on conflict (word) do nothing;

insert into private.questions (body) values
('What food could you eat every day for a week?'),
('What song always puts you in a good mood?'),
('What is your perfect lazy Sunday?'),
('Which small thing can spoil your mood fast?'),
('If you got a free flight tomorrow, where would you go?'),
('What did you want to be when you were little?'),
('Jollof rice, fried rice or ofada: which one wins?'),
('What is your go-to snack?'),
('Which film or series can you rewatch any time?'),
('What makes you feel properly cared for?'),
('Are you a morning person or a night owl, honestly?'),
('What would you do first if NEPA held light for a whole month?'),
('What is the funniest nickname you have ever had?'),
('Which chore do you dodge the most?'),
('What is your most used emoji?'),
('If you could master one skill overnight, what would it be?'),
('What is your idea of a great first hour after work or school?'),
('Rainy day: sleep, film or food?'),
('What is one thing you are weirdly good at?'),
('Which drink would you order right now?'),
('What childhood game did you love most?'),
('What would you buy first with a surprise ₦500,000?'),
('Beach, mountains or a quiet room with strong AC?'),
('What compliment do you secretly enjoy the most?'),
('What is your most repeated phrase?'),
('Which animal matches your personality?'),
('What always makes you laugh?'),
('Call, text or voice note?'),
('What small win are you proud of lately?'),
('What would your dream small chops plate have on it?')
on conflict (body) do nothing;

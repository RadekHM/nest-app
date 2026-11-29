-- Nine more birds to pick from in Us: crow, swan, penguin, puffin, flamingo,
-- chick, lovebird, hen and peacock. The list must match src/lib/birds.ts.
alter table public.profiles drop constraint profiles_avatar_check;

alter table public.profiles add constraint profiles_avatar_check
  check (avatar in (
    'sparrow', 'robin', 'owl', 'bluetit', 'duck', 'kingfisher',
    'crow', 'swan', 'penguin', 'puffin', 'flamingo', 'chick', 'lovebird', 'hen', 'peacock'
  ));

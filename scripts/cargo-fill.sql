-- Deterministic goods and value for every box, so the numbers on screen are the
-- same whoever reads them: the value follows the box number, not a random draw.
update saha.containers set
  cargo_value = 18000 + (abs(hashtext(number)) % 95000),
  commodity = (array['textiles','food','machinery','electronics','chemicals','general'])[1 + (abs(hashtext(number)) % 6)]
where cargo_value = 0 or commodity = 'general';

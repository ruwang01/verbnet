'use strict';

const practiceTypes = {
  match: {title:'Verb & object', zh:'动词找搭配', icon:'▤', description:'Choose the cards that go with a verb.', tone:'blue'},
  animals: {title:'Animal match', zh:'动物消消乐', icon:'🐾', description:'Match animals, then answer a question to keep playing.', tone:'violet'},
  pairs: {title:'Clear the pairs', zh:'词语配对', icon:'◇', description:'Match Chinese phrases with their meanings.', tone:'violet'},
  order: {title:'Sentence builder', zh:'拖动排序', icon:'↔', description:'Drag the word tiles into sentence order.', tone:'aqua'},
  replace: {title:'Swap a word', zh:'换一个词', icon:'⇄', description:'Keep the verb and change one word.', tone:'orange'},
  transfer: {title:'New situation', zh:'情境迁移', icon:'↪', description:'Use a familiar verb in a different setting.', tone:'blue'},
  picture: {title:'Read the picture', zh:'看图选动作', icon:'▧', description:'Choose the phrase that describes the picture.', tone:'violet'},
  hear: {title:'Listen & choose', zh:'听音选搭配', icon:'♪', description:'Listen to a phrase and choose what you heard.', tone:'aqua'},
};

const practiceGlosses = {
  苹果:['píngguǒ','apple'], 水:['shuǐ','water'], 面包:['miànbāo','bread'], 电影:['diànyǐng','movie'], 书:['shū','book'], 牛奶:['niúnǎi','milk'],
  米饭:['mǐfàn','rice'], 鞋:['xié','shoes'], 毛衣:['máoyī','sweater'], 衣服:['yīfu','clothes'], 手机:['shǒujī','mobile phone'], 票:['piào','ticket'], 电视:['diànshì','television'],
  吃苹果:['chī píngguǒ','eat an apple'], 喝牛奶:['hē niúnǎi','drink milk'], 买牛奶:['mǎi niúnǎi','buy milk'], 喝水:['hē shuǐ','drink water'], 开车:['kāichē','drive'],
  看书:['kàn shū','read a book'], 买书:['mǎi shū','buy a book'], 卖书:['mài shū','sell a book'], 看电影:['kàn diànyǐng','watch a movie'], 看电视:['kàn diànshì','watch TV'],
  写名字:['xiě míngzi','write a name'], 写字:['xiězì','write characters'], 听音乐:['tīng yīnyuè','listen to music'], 买票:['mǎi piào','buy a ticket'], 买衣服:['mǎi yīfu','buy clothes'],
  喝:['hē','drink'], 我:['wǒ','I'], 想:['xiǎng','want to'], 看:['kàn','watch or read'], 喜欢:['xǐhuan','like'], 今天:['jīntiān','today'], 她:['tā','she'], 在家:['zài jiā','at home'], 工作:['gōngzuò','work'],
  起床:['qǐchuáng','get up'], 睡觉:['shuìjiào','go to sleep'], 上课:['shàngkè','attend class'], 坐飞机:['zuò fēijī','take a plane'], 坐车:['zuò chē','go by car or other vehicle'],
};

const practiceQuestions = {
  match:[
    {target:'吃', prompt:'Pick all the foods that go with this verb.', choices:['苹果','水','面包','电影'], answers:['苹果','面包'], feedback:'吃苹果 and 吃面包 are both natural. Use 喝水 for drinking water.'},
    {target:'喝', prompt:'Pick all the drinks that go with this verb.', choices:['水','牛奶','米饭','鞋'], answers:['水','牛奶'], feedback:'喝水 and 喝牛奶 both work.'},
    {target:'看', prompt:'What can you watch or read? Pick all the words that fit this meaning.', choices:['电影','书','牛奶','面包'], answers:['电影','书'], feedback:'看电影 means “watch a movie.” 看书 means “read a book.”'},
    {target:'穿', prompt:'Pick all the things you can put on or wear.', choices:['鞋','毛衣','书','米饭'], answers:['鞋','毛衣'], feedback:'穿鞋 and 穿毛衣 both go with the verb 穿.'},
  ],
  order:[
    {target:'想', prompt:'Build “I want to drink water.” Start with 我.', choices:['喝','我','水','想'], answers:['我','想','喝','水'], feedback:'我想喝水。 Put 想 before the action you want to do.'},
    {target:'喜欢', prompt:'Build “I like watching movies.” Start with 我.', choices:['看','电影','我','喜欢'], answers:['我','喜欢','看','电影'], feedback:'我喜欢看电影。 The activity comes after 喜欢.'},
    {target:'工作', prompt:'Build “She works at home.” Start with 她.', choices:['工作','她','在家'], answers:['她','在家','工作'], feedback:'她在家工作。 The place goes before the action in this sentence.'},
    {target:'买书', prompt:'Build “Today, I want to buy books.” Start with 今天.', choices:['想','我','买书','今天'], answers:['今天','我','想','买书'], feedback:'今天我想买书。 This sentence puts the time first.'},
  ],
  replace:[
    {target:'吃', prompt:'Keep the verb. Change the food to bread.', line:['我吃','苹果','。'], choices:['面包','米饭','牛奶','电影'], answers:['面包'], feedback:'我吃面包。 The verb stays the same. The food changes.'},
    {target:'喝', prompt:'Keep the verb. Change the drink to milk.', line:['我喝','水','。'], choices:['牛奶','面包','苹果','米饭'], answers:['牛奶'], feedback:'我喝牛奶。 Both 水 and 牛奶 can go with 喝.'},
    {target:'看', prompt:'Keep the verb. Change the activity to reading a book.', line:['我看','电影','。'], choices:['书','电视','手机','面包'], answers:['书'], feedback:'我看书。 看 can mean “watch” or “read,” depending on what follows.'},
    {target:'买', prompt:'Keep the verb. Change what you buy to clothes.', line:['我买','书','。'], choices:['衣服','票','电影','牛奶'], answers:['衣服'], feedback:'我买衣服。 The thing you buy comes after 买.'},
  ],
  transfer:[
    {target:'看', model:'我在家看电影。', prompt:'Now you are at the library and want to read. Use the same verb in this new situation.', choices:['看书','买书','看电视','看电影'], answers:['看书'], feedback:'看书 uses 看 for reading, just as 看电影 uses it for watching.'},
    {target:'买', model:'我去书店买书。', prompt:'Now you need a ticket for a movie. Which phrase fits this situation?', choices:['买票','买书','看电影','买衣服'], answers:['买票'], feedback:'买票 means to buy a ticket. The object changes, and 买 stays the same.'},
    {target:'喝', model:'我早上喝牛奶。', prompt:'You are thirsty after walking. You have a bottle of water. Which action fits?', choices:['喝水','喝牛奶','买牛奶','吃苹果'], answers:['喝水'], feedback:'喝水 applies the same verb to a different drink.'},
    {target:'坐', model:'我坐车去学校。', prompt:'You are at the airport and will travel by air. Use the same verb.', choices:['坐飞机','坐车','开车','起床'], answers:['坐飞机'], feedback:'坐车 and 坐飞机 both use 坐 for the means of transport.'},
  ],
  picture:[
    {image:'read', alt:'A person is sitting with an open book and looking at its pages.', prompt:'Which phrase describes the action in the picture?', choices:['看书','开车','喝水','买书'], answers:['看书'], feedback:'看书 means to read a book.'},
    {image:'drink', alt:'A person is tilting a clear cup of water to their lips.', prompt:'Which phrase describes the action in the picture?', choices:['喝水','写字','睡觉','吃苹果'], answers:['喝水'], feedback:'喝水 means to drink water.'},
    {image:'write', alt:'A person is holding a pencil and making marks on a sheet of paper.', prompt:'Which phrase describes the action in the picture?', choices:['写字','听音乐','睡觉','开车'], answers:['写字'], feedback:'写字 means to write characters.'},
    {image:'sleep', alt:'A person is lying in bed with closed eyes under a blanket.', prompt:'Which phrase describes the action in the picture?', choices:['睡觉','起床','开车','买票'], answers:['睡觉'], feedback:'睡觉 means to sleep or to go to sleep.'},
  ],
  hear:[
    {prompt:'Listen and choose the phrase you hear.', audio:'喝牛奶', choices:['喝牛奶','买牛奶','喝水'], answers:['喝牛奶'], feedback:'You heard 喝牛奶, “drink milk.”'},
    {prompt:'Listen and choose the phrase you hear.', audio:'开车', choices:['开车','看书','买书'], answers:['开车'], feedback:'You heard 开车, “drive.”'},
    {prompt:'Listen and choose the phrase you hear.', audio:'看电影', choices:['看电影','看电视','听音乐'], answers:['看电影'], feedback:'You heard 看电影, “watch a movie.”'},
    {prompt:'Listen and choose the phrase you hear.', audio:'写名字', choices:['写名字','看书','写字'], answers:['写名字'], feedback:'You heard 写名字, “write a name.”'},
  ],
};

const pairBank = ['吃苹果','喝水','看电影','开车','写名字','买书','听音乐','起床','睡觉','看书','买票','坐飞机'];

const animalQuestions = [
  {target:'喝', prompt:'Which card makes the phrase “drink water”?', choices:['水','牛奶','书','面包'], answers:['水'], feedback:'喝水 means “drink water.”'},
  {target:'看', prompt:'Which card makes the phrase “watch a movie”?', choices:['电影','书','米饭','水'], answers:['电影'], feedback:'看电影 means “watch a movie.”'},
  {target:'穿', prompt:'Which card makes the phrase “put on shoes”?', choices:['鞋','毛衣','书','牛奶'], answers:['鞋'], feedback:'穿鞋 means “put on shoes.”'},
  {target:'买', prompt:'Which card makes the phrase “buy a ticket”?', choices:['票','书','衣服','水'], answers:['票'], feedback:'买票 means “buy a ticket.”'},
];

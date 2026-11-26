"""Cardápio do Esfihou! copiado do cardápio online (now.swfast.com.br/esfihoudelivery) em 26/11/2026.
Nome, descrição e preço como estão lá (grafia corrigida só em erro de digitação).
A foto é a do próprio cardápio online; o arquivo fica em public/esfihou/fotos/<foto>.webp.
"""
S = "https://static.swfast.com.br/images/"

CATEGORIAS = [
    ("Combos", [
        ("Combo Família 1", "4 de carne, 3 de queijo, 3 de calabresa e 1 Guaraná 2 l.", 87.90, "combo-familia-1", S + "94c525fd-9f62-4292-9f81-712ecec00053/2e9f0225f17a6c39ab53f2ec01735713d7858f7915ca6efce88edf20381e8cb1.jpeg"),
        ("Combo Família 2", "3 de carne, 3 de calabresa, 2 de queijo, 2 de brigadeiro e 1 Guaraná 2 l.", 89.90, "combo-familia-2", S + "ff674b90-ebcb-45f3-9f0f-dab676df3cf8/aa9617017de503190aedf0df75069ade44d2c5e41c8b1aacddcdc31f49aee63a.webp"),
        ("Combo Família 3", "3 de carne, 2 de queijo, 2 de calabresa, 2 de frango, 1 de brigadeiro e 1 Guaraná 2 l.", 92.90, "combo-familia-3", S + "c4c10445-a95d-46e7-bffe-7daa33183168/feef987ea0f6f253060632d556619eefe9997db95f6fe2f18b280653c0a7c84d.webp"),
        ("Combo Seis 1", "2 de carne, 2 de queijo, 2 de calabresa e 1 Guaraná 350 ml.", 51.90, "combo-seis", S + "56df7659-3b4e-458c-8290-66cea8ace1ba/7c94d9857e498749c70cced8c2d3f656349a7e797bed0cec9146126e7caa89c5.webp"),
        ("Combo Seis 2", "2 de carne, 2 de calabresa, 1 de queijo, 1 de brigadeiro e 1 Coca-Cola 350 ml.", 51.90, "combo-seis", None),
        ("Combo Seis 3", "2 de carne, 2 de calabresa, 1 de marguerita, 1 de banana e 1 Coca-Cola 350 ml.", 51.90, "combo-seis", None),
        ("Quarteto Queijo", "4 esfihas de queijo.", 29.90, "quarteto-queijo", S + "404bc34f-c162-4f1e-83e0-1dc0b3ed5e5f/650c885cbfec77e280eb260894bb2d5c30efc8ef13d442be64268809318de700.jpeg"),
        ("Quarteto Carne", "4 esfihas de carne.", 28.90, "quarteto-carne", S + "60b16c6f-55e7-4aa4-b42b-509e47e2f4ce/1a80b02522a2bd4e557763ff20e4e3ecfbd02c02739df3c0cca8b222b09aa783.jpeg"),
        ("Combo Trio 1", "1 de carne, 1 de queijo, 1 de calabresa e 1 Guaraná 350 ml.", 27.90, "combo-trio", S + "58dc2d18-196d-49eb-8918-27f241d62583/a33b6b99c7e7a7802c5e9f95e4f2c003703c15b49ea21a69ecb5807df789e2bb.webp"),
        ("Combo Trio 2", "1 de carne, 1 de calabresa, 1 de banana e 1 Coca-Cola 350 ml.", 28.90, "combo-trio", None),
        ("Combo Trio 3", "1 de carne, 1 de marguerita, 1 de brigadeiro e 1 Coca-Cola 350 ml.", 31.90, "combo-trio", None),
        ("Quarteto Doce", "1 de brigadeiro, 1 de doce de leite, 1 de banana com leite condensado e 1 de romeu e julieta.", 31.90, "quarteto-doce", S + "5c317047-155d-4ea6-bdcc-6ca65a7c6017/08c4010b6faee9ee8dec2dd64aab88b9d770a1e4e3929cae09ce52764c179f6f.jpeg"),
    ]),
    ("Esfihas especiais", [
        ("Camarão", "Camarão grelhado e queijo muçarela.", 13.99, "camarao", S + "7c9c6dc6-a0cf-41cf-ad37-7d6f65ed8be7/db46e2659d41eb4bc9102c8b3d4d2fc9263b74cf646cec883bc179f62ebe1bec.jpeg"),
        ("Rúcula com tomate seco", "Queijo muçarela, rúcula e tomate seco.", 10.99, "rucula", S + "f46caecc-aad9-4a8a-9255-bb2d5f63c675/a050ed898298281196f670d584f4b7dbfa7907ffd1146659bd71cfc27dc28409.webp"),
        ("Costela", "Costela desfiada e cebola caramelizada.", 10.99, "costela", S + "056eace7-cb07-438e-9362-ac0f494759e4/e3a7bcd16882b9d49fe5b92cb77e6a8b7609d05402906dda322033cc792156fa.webp"),
    ]),
    ("Esfihas salgadas", [
        ("Carne", "Carne moída temperada com cebola, tomate e limão.", 8.99, "carne", S + "a6883982-6844-4713-af99-b9ec21a7172b/850471da45db86442f54fb4fd2cd6c1d711df0b12021a83eb3e6bf8e8d3c8cf9.jpeg"),
        ("Carne com queijo", None, 9.99, "carne-queijo", S + "9bf3bd4e-f7e9-4d88-b8a8-7478a9adda4a/958dbddd592df2298ac9bed43dd32a4b714281f8706289fd1310b1b7f73d1d60.jpeg"),
        ("Bacon", "Bacon frito e queijo muçarela.", 8.99, "bacon", S + "2b357aa9-0c14-4b9e-b777-eb80b9534670/e66e5cc410485eaaf7f6b9bfe23ec84fa8473f8ce02e0a6ad8eac33d07824b13.webp"),
        ("Bacon com brócolis", "Bacon crocante, muçarela e brócolis.", 8.99, "bacon-brocolis", S + "45b36606-a5f4-4c7e-973f-0eb0d74eac3a/440334a91585afa5a4930f735b8f1242d2bb2db95318f376387648a967ca5a1c.jpeg"),
        ("Bacon com cheddar", "Bacon frito e cheddar.", 8.99, "bacon-cheddar", S + "4c0afff9-3657-4bce-a411-8d1c1c8730cb/b35621e9dd0e4aa93b1c7ea5541f94d1832dc749b49ba54d07989b5e81d7be4f.jpeg"),
        ("Calabresa", "Calabresa com cebola.", 8.99, "calabresa", S + "ef3c698e-24cc-43fb-bc00-2b94586532ec/a364cec7326f4f8111e6461d3018defa86f6660d37ae09208bcc2dbeba87db83.jpeg"),
        ("Calabresa com queijo", "Calabresa com queijo muçarela.", 9.99, "calabresa-queijo", S + "be07c362-3b02-47c7-992b-369ddc9b103f/5c375f9e1d4b0bc2afcb708173fbc978a2a1917ec687b685b0162621c0777fd2.jpeg"),
        ("Frango com requeijão", "Frango desfiado, requeijão cremoso e queijo muçarela.", 8.99, "frango", S + "48567a32-f200-4f0a-a2f8-325c8a26d687/c812db214c9939e2d5b291d819c3c4edcc8cc696b22d303d86117254ac938b79.jpeg"),
        ("Marguerita", "Muçarela, tomate e manjericão desidratado.", 8.99, "marguerita", S + "ee4b1483-148d-400b-a921-9d5fc584b0fe/2f299651e56e32a1767b4e54bc4611326b14413e53f4e4f206c8844f1184c46c.jpeg"),
        ("Queijo", "Queijo muçarela.", 8.99, "queijo", S + "2d62a71b-0876-463f-ab77-917ed97b6f5c/e296efee20f89f8e38ca0db694ee383feae7ac755da0b65d396b66f2a6106261.webp"),
        ("Dois queijos", "Queijo muçarela e cheddar.", 8.99, "dois-queijos", S + "de65366a-081d-4ab4-b525-d70dd3a0bab2/94ba9fbed3bdccb2e784924fcec86b2083394c9135bfc6444c72ae5049ca2d2f.webp"),
        ("Três queijos", "Queijo muçarela, cheddar e gorgonzola.", 9.99, "tres-queijos", S + "0d0df633-8f17-4338-9255-36729790470a/c000e93f875a830153f50ec93ee80a943108024746df44156371028d738aa138.webp"),
        ("Alho crocante", "Queijo muçarela, gorgonzola e alho crocante.", 8.99, "alho", S + "b1461c88-5152-4c6a-98fe-b76944a03e63/e4608a18c52c3821e1752ca181d65624486afa3436da0818ac85d51b04949265.jpeg"),
        ("Abobrinha dourada", "Abobrinha e alho frito.", 8.99, "abobrinha", S + "4e1b8ff4-1f09-4ad1-99df-86df930bc61f/a12474f7805ef4af55bbcf24b036ddf348f7269d7c2e219b10270ae0a8b53fc5.jpeg"),
    ]),
    ("Esfihas doces", [
        ("Brigadeiro", "Chocolate cremoso com granulado.", 9.50, "brigadeiro", S + "74e0ba07-9611-41f4-9f9e-e3e11e076ba7/415ff393f1bba2a2cf1deab58ebcde3346c5434fa2de58867ae67a5aac156c25.jpeg"),
        ("Romeu e julieta", "Queijo muçarela e goiabada.", 9.50, "romeu", S + "ca30de25-9bd6-4ce3-b188-ba2593edab0d/28bee8a6b48668a441b0d1d583f7b53b5335db4622c1603a121a1815dc6cf067.jpeg"),
        ("Banana com canela", "Banana, canela e leite condensado.", 8.99, "banana-canela", S + "98a35e3d-0fd1-411d-aa3b-ad042c079efc/a1b323a8e9f31e963fd8df679dff0a9727e92c267caa538179eecd204ea61743.jpeg"),
        ("Banana nevada", "Banana com chocolate branco maçaricado.", 10.99, "nevada", S + "7d5d2e2e-7cd2-4bbb-9235-f66bdc4312a0/c40924e70efa9da3d37bf8aaead34f936ff69f97e587d5370c60e327861a1ae1.jpeg"),
        ("Nutella", "Nutella bem caprichada.", 10.99, "nutella", S + "687a2b09-e113-4ac0-b3ac-62121a922157/21a4c2ab2f1955a04b5d9f172cc9862d92340db71e8a94b5fe34112d0bf6381a.jpeg"),
        ("Doce de leite", "Doce de leite cremoso.", 9.50, "doce-de-leite", S + "cac697d6-6c3e-4670-8133-1a4c96d52935/28789b5a35768546aa6be1ce73b2ca2ea9a8f7a3e857be30b23344a63bec0683.webp"),
        ("Prestígio", None, 9.50, "prestigio", S + "e0e9c825-18bf-43e0-b21a-992a53291ae3/1d32dac4642cff155b3f83f822ec31d70476d3345b255c44236426e5eedc0919.jpeg"),
    ]),
    ("Refrigerantes", [
        ("Coca-Cola 350 ml", None, 7.90, "coca", S + "385e5d82-5823-42a0-a689-02903a8e821e/78e7b823e206250ab76833d82e0455f796a9a0b009c4d95682d14f85140a63ca.jpeg"),
        ("Coca-Cola Zero 350 ml", None, 7.90, "coca-zero", S + "bc48b6ef-fa04-416e-b0e7-f2ef4d306215/e1959635b85fe4a7b198b80146f77910cad15fcf240499fff085f81b502aaeb4.jpeg"),
        ("Guaraná 350 ml", None, 7.90, "guarana", S + "b5792fc9-f698-4f68-b744-5d489b749280/b062e9db0b57fd947824a4ac4ee58c5f70e114b51e8d0950fc33f8fc297e2b84.jpeg"),
        ("Guaraná Zero 350 ml", None, 7.90, "guarana-zero", S + "6b12b0b7-914b-4b67-bff4-505601098f1b/feb7e588c5649ba10c32fa9f670e01847803efa1a1bac3d1f1a13a107bce5011.jpeg"),
        ("Fanta Uva 350 ml", None, 6.90, "fanta-uva", S + "e25c29d3-2fed-4424-86eb-eaf4a25a5e02/d3a36d99644042f9e7128ad73724d0784a2b920786e8a093c10225c5a0b0b9cc.jpeg"),
        ("Fanta Laranja 350 ml", None, 6.90, "fanta-laranja", S + "c705305d-4218-4b4a-87ce-78d6d372eff8/4cce7d45796ef6c2d9c17160b05a208f4993a8ccc5d8312e1f37233680febef8.webp"),
        ("Coca-Cola 2 l", None, 15.90, "coca-2l", S + "50a841c6-dc3d-4f69-aa8e-95e1e7c9d65d/ebf534bffe485ff35cb809e226c0cf9a39f849b61af2e7865208ad6af9f128b9.webp"),
        ("Guaraná 1,5 l", None, 14.90, "guarana-15l", S + "1ce39ac1-96f3-4f37-84ff-03315126723a/e1937e196ab1318867abca65e344aa35b94082bfa96cecfe4f35db28b9f3f159.webp"),
        ("Fanta Laranja 2 l", None, 12.90, "fanta-2l", S + "3de0a823-df15-4460-981a-ab87418be4eb/930a737e87d5fa9b227fbd3ecd4ba45b57a60226421f61f76fbb49bc6eb307ed.webp"),
    ]),
    ("Cervejas", [
        ("Skol 350 ml", None, 7.90, "skol", S + "296799ef-d477-44f7-9e95-a046d1eb58dd/3911f5e55f3cde4a10543f7926f4c7e746760ef1c28940f03298bb25f4d2deff.jpeg"),
        ("Brahma Puro Malte 350 ml", None, 8.90, "brahma", S + "9bba24f5-ce94-4e9e-b669-8883c4d4abf5/08e13067fb28eb3de40f0336299eec975a5daddf33d1c2537fec5ba32019430b.jpeg"),
        ("Heineken lata 350 ml", None, 11.90, "heineken", S + "e46f6751-4e88-4a2a-95a6-ce7aeca44b51/0ef1e0764472e8d1ce5b3b0a921306638a4d6f7add2b40dcbf94581dbbe1acb1.jpeg"),
    ]),
]

# Os mais pedidos de destaque no topo do cardápio
DESTAQUES = {"Combo Família 1", "Carne", "Costela", "Nutella"}
